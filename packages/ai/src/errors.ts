/** Raised when a provider answers but the answer is unusable (HTTP error, bad JSON, wrong shape). */
export class ProviderError extends Error {
  constructor(
    public readonly provider: string,
    message: string,
    public readonly retryable = true,
  ) {
    super(`${provider}: ${message}`);
    this.name = 'ProviderError';
  }
}

/** Raised when every provider in the chain failed. */
export class AllProvidersFailedError extends Error {
  constructor(public readonly attempts: { provider: string; model: string; error: string }[]) {
    super(
      `All AI providers failed: ${attempts.map((a) => `${a.provider}/${a.model} (${a.error})`).join('; ')}`,
    );
    this.name = 'AllProvidersFailedError';
  }
}
