function isUnsupportedTransaction(error) {
  return (
    (error?.code === 20 || error?.codeName === "IllegalOperation") &&
    /transaction numbers are only allowed on a replica set member or mongos/i.test(
      error?.message ?? "",
    )
  );
}

export async function runWorkspaceTransaction({
  mongooseInstance,
  operation,
  fallback,
  logger = console,
}) {
  const session = await mongooseInstance.startSession();
  let transactionResult;
  let transactionSucceeded = false;
  let transactionUnsupported = false;
  let transactionFailed = false;
  let transactionError;

  try {
    transactionResult = await session.withTransaction(() => operation(session));
    transactionSucceeded = true;
  } catch (error) {
    if (isUnsupportedTransaction(error)) {
      transactionUnsupported = true;
    } else {
      transactionFailed = true;
      transactionError = error;
    }
  }

  try {
    await session.endSession();
  } catch (error) {
    logger.error(
      "MongoDB session cleanup failed during workspace operation:",
      error instanceof Error ? error.name : "UnknownError",
    );
  }

  if (transactionSucceeded) return transactionResult;
  if (transactionFailed) throw transactionError;
  if (transactionUnsupported) return fallback();
  throw new Error("Workspace transaction ended without a known result.");
}
