import { LOG_PREFIX, reportError } from "./reportError";

type GlobalHandler = (error: Error, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler?: () => GlobalHandler;
  setGlobalHandler: (handler: GlobalHandler) => void;
}

interface HermesInternalLike {
  enablePromiseRejectionTracker?: (options: {
    allRejections: boolean;
    onUnhandled: (id: number, error: unknown) => void;
    onHandled: (id: number) => void;
  }) => void;
}

/**
 * Hooks uncaught JS errors and unhandled promise rejections (Hermes).
 * Native Android/iOS crashes still appear only in logcat/Xcode — not here.
 */
export function installGlobalErrorHandlers(): void {
  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (errorUtils?.setGlobalHandler) {
    const previous = errorUtils.getGlobalHandler?.();
    errorUtils.setGlobalHandler((error, isFatal) => {
      reportError(
        error,
        { area: "global", action: isFatal ? "fatal" : "uncaught" },
        isFatal ? "fatal" : "error",
      );
      previous?.(error, isFatal);
    });
  } else {
    console.error(`${LOG_PREFIX} global: ErrorUtils not available`);
  }

  const hermes = (globalThis as { HermesInternal?: HermesInternalLike }).HermesInternal;
  if (hermes?.enablePromiseRejectionTracker) {
    hermes.enablePromiseRejectionTracker({
      allRejections: true,
      onUnhandled: (_id, error) => {
        reportError(error, { area: "promise", action: "unhandled" });
      },
      onHandled: () => {},
    });
  } else {
    console.log(
      `${LOG_PREFIX} promise rejection tracker not available (non-Hermes or older runtime)`,
    );
  }

  console.log(
    `${LOG_PREFIX} handlers installed — JS errors log here; native Android crashes need adb logcat`,
  );
}
