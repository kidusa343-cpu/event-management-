export function toPublicUser(user) {
    return {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerifiedAt !== null,
        platformRole: user.platformRole,
        createdAt: user.createdAt.toISOString(),
    };
}
//# sourceMappingURL=user.serializer.js.map