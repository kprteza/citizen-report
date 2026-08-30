import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ErrorBoundary } from "./ErrorBoundary";

export function AppErrorBoundary({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <ErrorBoundary
      title={t("errors.title")}
      message={t("errors.message")}
      retryLabel={t("errors.retry")}
    >
      {children}
    </ErrorBoundary>
  );
}
