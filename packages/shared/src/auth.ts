import { z } from 'zod';

export const SUPPORTED_LOCALES = ['en', 'es', 'it', 'pt'] as const;
export const localeSchema = z.enum(SUPPORTED_LOCALES);
export type Locale = z.infer<typeof localeSchema>;

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** 10–128 characters; length matters more than character classes (NIST SP 800-63B). */
export const passwordSchema = z
  .string()
  .min(10, 'Password must have at least 10 characters')
  .max(128, 'Password must have at most 128 characters');

export const registerBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  locale: localeSchema.default('en'),
});
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const loginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const refreshBodySchema = z.object({
  refreshToken: z.string().min(32).max(256),
});
export type RefreshBody = z.infer<typeof refreshBodySchema>;

export const userSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  locale: localeSchema,
  createdAt: z.iso.datetime(),
});
export type User = z.infer<typeof userSchema>;

export const authTokensSchema = z.object({
  accessToken: z.string(),
  /** Seconds until the access token expires. */
  expiresIn: z.number().int().positive(),
  refreshToken: z.string(),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

export const authResponseSchema = authTokensSchema.extend({
  user: userSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;
