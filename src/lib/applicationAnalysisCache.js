const ANALYSIS_CACHE_KIND = 'student-application-analysis';

export function readApplicationAnalysisCache(value) {
    if (typeof value !== 'string' || !value) return null;

    try {
        const cache = JSON.parse(value);
        if (
            cache?.kind !== ANALYSIS_CACHE_KIND ||
            cache.version !== 1 ||
            !cache.analysis ||
            typeof cache.analysis !== 'object'
        ) return null;

        return cache;
    } catch {
        return null;
    }
}

export function readLegacyApplicationSummary(value) {
    const cache = readApplicationAnalysisCache(value);
    return cache ? cache.previous_ai_summary || '' : value || '';
}
