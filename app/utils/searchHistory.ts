import { ApplicationSettings } from '@nativescript/core';

const SEARCH_HISTORY_KEY = 'search_history';
const MAX_SEARCH_HISTORY = 20;

export interface SearchHistoryItem {
    query: string;
    timestamp: number;
}

/**
 * Get all search history items
 */
export function getSearchHistory(): SearchHistoryItem[] {
    try {
        const historyJson = ApplicationSettings.getString(SEARCH_HISTORY_KEY, '[]');
        return JSON.parse(historyJson) as SearchHistoryItem[];
    } catch (error) {
        console.error('Failed to get search history:', error);
        return [];
    }
}

/**
 * Add a new search query to history
 * @param query - The search query to add
 * @returns The updated search history
 */
export function addSearchHistory(query: string): SearchHistoryItem[] {
    try {
        const trimmedQuery = query.trim();
        if (!trimmedQuery) {
            return getSearchHistory();
        }

        let history = getSearchHistory();

        // Remove duplicate if exists (to move it to top)
        history = history.filter(item => item.query.toLowerCase() !== trimmedQuery.toLowerCase());

        // Add new item at the beginning
        history.unshift({
            query: trimmedQuery,
            timestamp: Date.now()
        });

        // Limit history size
        if (history.length > MAX_SEARCH_HISTORY) {
            history = history.slice(0, MAX_SEARCH_HISTORY);
        }

        ApplicationSettings.setString(SEARCH_HISTORY_KEY, JSON.stringify(history));
        return history;
    } catch (error) {
        console.error('Failed to add search history:', error);
        return getSearchHistory();
    }
}

/**
 * Remove a specific search query from history
 * @param query - The search query to remove
 * @returns The updated search history
 */
export function removeSearchHistory(query: string): SearchHistoryItem[] {
    try {
        let history = getSearchHistory();
        history = history.filter(item => item.query.toLowerCase() !== query.trim().toLowerCase());
        ApplicationSettings.setString(SEARCH_HISTORY_KEY, JSON.stringify(history));
        return history;
    } catch (error) {
        console.error('Failed to remove search history:', error);
        return getSearchHistory();
    }
}

/**
 * Clear all search history
 */
export function clearSearchHistory(): void {
    try {
        ApplicationSettings.remove(SEARCH_HISTORY_KEY);
    } catch (error) {
        console.error('Failed to clear search history:', error);
    }
}
