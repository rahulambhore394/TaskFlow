export function serializeUser(user) {
  if (!user || typeof user !== "object") {
    return null;
  }

  const userId = user._id ?? user.id;

  return {
    id: userId == null ? undefined : String(userId),
    name: user.name,
    email: user.email,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
