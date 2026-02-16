<script context="module" lang="ts">
    import { TextField } from '@nativescript-community/ui-material-textfield';
    import { Utils } from '@nativescript/core';
    import { onDestroy } from 'svelte';
    import { NativeViewElementNode } from '@nativescript-community/svelte-native/dom';
    import { lc } from '~/helpers/locale';
    import { colors } from '~/variables';
    import type { SearchFilterOptions } from './SearchFilters.svelte';
    import { addSearchHistory } from '~/utils/searchHistory';
</script>

<script lang="ts">
    import SearchFilters from './SearchFilters.svelte';

    let { colorBackground, colorOnSurface, colorPrimary } = $colors;
    $: ({ colorBackground, colorOnSurface, colorPrimary } = $colors);

    export let refresh: (force?: boolean, filter?: string, filterOptions?: SearchFilterOptions) => void;
    let searchTF: NativeViewElementNode<TextField>;
    let searchFilters: SearchFilters;
    let filter: string = null;
    let filterOptions: SearchFilterOptions = {};
    export let visible = false;
    let filtersVisible = false;

    export function showSearch() {
        visible = true;
        searchTF?.nativeView?.requestFocus();
    }
    export function hideSearch() {
        clearSearch();
    }
    function blurTextField() {
        Utils.dismissSoftInput();
    }
    export function unfocusSearch() {
        if (searchAsTypeTimer) {
            clearTimeout(searchAsTypeTimer);
            searchAsTypeTimer = null;
        }
        blurTextField();
    }
    let searchAsTypeTimer;
    function clearSearch(clearQuery = true, hideSearchValue = true) {
        // DEV_LOG && console.log('clearSearch', clearQuery, hideSearchValue);
        if (searchAsTypeTimer) {
            clearTimeout(searchAsTypeTimer);
            searchAsTypeTimer = null;
        }
        const needsRefresh = filter?.length > 0 || hasActiveFilters();
        if (clearQuery) {
            if (filter?.length) {
                filter = null;
            }
            searchTF.nativeView.text = '';
        }
        if (hideSearchValue) {
            searchTF?.nativeView?.clearFocus();
            visible = false;
        }
        if (needsRefresh) {
            refresh(false, undefined, {});
        }
    }
    function hasActiveFilters(): boolean {
        return !!(filterOptions && (
            filterOptions.createdDateFrom || filterOptions.createdDateTo ||
            filterOptions.modifiedDateFrom || filterOptions.modifiedDateTo ||
            (filterOptions.tags && filterOptions.tags.length > 0) ||
            filterOptions.folder
        ));
    }
    function showFilters() {
        filtersVisible = true;
        searchFilters?.show();
    }
    function hideFilters() {
        filtersVisible = false;
        searchFilters?.hide();
    }
    function onApplyFilters(filters: SearchFilterOptions) {
        filterOptions = filters;
        refresh(false, filter || undefined, filters);
    }
    function onTextChanged(text: string) {
        const query = text.toLowerCase();
        // DEV_LOG && console.log('onTextChanged', query, filter);
        if (query !== filter) {
            if (query) {
                if (searchAsTypeTimer) {
                    clearTimeout(searchAsTypeTimer);
                    searchAsTypeTimer = null;
                }
                if (query && query.length > 1) {
                    searchAsTypeTimer = setTimeout(() => {
                        searchAsTypeTimer = null;
                        // Save search to history
                        addSearchHistory(query);
                        refresh(false, query, filterOptions);
                    }, 500);
                } else {
                    // the timeout is to allow svelte to see changes with $:
                    setTimeout(() => {
                        clearSearch(false, false);
                    }, 0);

                    if (query.length === 0 && filter?.length > 0) {
                        unfocusSearch();
                    }
                }
            }
            filter = query;
        }
    }
    onDestroy(() => {
        blurTextField();
    });
</script>

<gridlayout backgroundColor={colorBackground} col={1} colSpan={2} visibility={visible ? 'visible' : 'hidden'}>
    <gridlayout columns="*,auto" verticalAlignment="center">
        <textfield
            bind:this={searchTF}
            col={0}
            autocapitalizationType="none"
            hint={lc('search')}
            paddingRight={90}
            placeholder={lc('search')}
            returnKeyType="search"
            variant="outline"
            on:returnPress={(e) => {
                const query = searchTF?.nativeView?.text?.toLowerCase();
                if (query && query.length > 1) {
                    addSearchHistory(query);
                }
                blurTextField();
            }}
            on:textChange={(e) => onTextChanged(e['value'])} />
        <stacklayout col={1} orientation="horizontal" verticalAlignment="center" marginLeft={-40}>
            <mdbutton
                class="actionBarButton"
                height={36}
                text="mdi-filter"
                variant="text"
                color={filtersVisible || hasActiveFilters() ? colorPrimary : colorOnSurface}
                on:tap={showFilters} />
            <mdbutton
                class="actionBarButton"
                height={36}
                text="mdi-close"
                variant="text"
                visibility={filter?.length > 0 ? 'visible' : 'hidden'}
                on:tap={() => clearSearch()} />
        </stacklayout>
    </gridlayout>
</gridlayout>

<SearchFilters bind:this={searchFilters} onApplyFilters={onApplyFilters} />
