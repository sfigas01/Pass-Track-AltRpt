// Stands in for server/auth. Sign-in goes through Google, so tests name the user in a header instead.
export const setupAuth = async () => {};

export const isAuthenticated = (req: any, res: any, next: any) => {
  const sub = req.headers["x-test-user"];
  if (!sub) return res.status(401).json({ message: "Unauthorized" });
  req.user = { claims: { sub } };
  next();
};
