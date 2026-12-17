import { authClient } from "@client/lib/auth-client";
import { useQuery } from "@tanstack/react-query";

export const LINKED_ACCOUNTS_QUERY_KEY = ["auth", "linked-accounts"] as const;

/**
 * The user's sign-in methods (Better Auth accounts). `hasPassword` is false
 * for accounts created through a social provider only.
 */
export function useLinkedAccounts() {
	const query = useQuery({
		queryKey: LINKED_ACCOUNTS_QUERY_KEY,
		queryFn: async () => {
			const { data, error } = await authClient.listAccounts();
			if (error) throw new Error(error.message ?? "Failed to load accounts");
			return data ?? [];
		},
	});
	const accounts = query.data ?? [];
	return {
		...query,
		accounts,
		hasPassword: accounts.some((a) => a.providerId === "credential"),
	};
}
