import { useTranslation } from "react-i18next";
import { ErrorView } from "./ErrorView";

export function NotFoundError() {
	const { t } = useTranslation();
	return (
		<ErrorView
			code="404"
			title={t("errors.notFound.title", "Page not found")}
			description={t(
				"errors.notFound.description",
				"The page you're looking for doesn't exist or has been moved.",
			)}
		/>
	);
}
