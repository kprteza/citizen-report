/** True when this process must not insert or delete sample map data. */
export function isProductionEnvironment(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.APP_ENV === "production" ||
    process.env.CITIZEN_REPORT_ENV === "production"
  );
}

export function assertSeedingAllowed(): void {
  if (isProductionEnvironment()) {
    throw new Error(
      "Refusing to seed map data because NODE_ENV, APP_ENV, or CITIZEN_REPORT_ENV is production.",
    );
  }
}
