/** Add the required Foundry document envelope to wholly synthetic source summaries in tests. */
export function withSyntheticAdvancementRecords<T extends {
  advancements: Array<{
    id: string;
    type: string;
    dependencies?: Array<{ uuid: string }>;
    raw: Record<string, unknown>;
  }>;
}>(summary: T): T {
  return {
    ...summary,
    advancements: summary.advancements.map((advancement) => {
      const rawConfiguration = isRecord(advancement.raw.configuration) ? advancement.raw.configuration : {};
      const configuration = { ...rawConfiguration };
      if (advancement.type === 'ItemChoice') {
        const choices = typeof configuration.choices === 'number'
          ? { 0: { count: configuration.choices } }
          : configuration.choices;
        configuration.choices = choices;
        configuration.pool ??= advancement.dependencies?.map((dependency) => dependency.uuid) ?? [];
      } else if (advancement.type === 'Trait' && typeof configuration.choices === 'number') {
        configuration.choices = [{ count: configuration.choices, pool: Array.isArray(configuration.pool) ? configuration.pool : [] }];
        delete configuration.pool;
      }
      return {
        ...advancement,
        raw: {
          ...advancement.raw,
          _id: advancement.raw._id ?? advancement.id,
          type: advancement.raw.type ?? advancement.type,
          configuration,
        },
      };
    }),
  } as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
