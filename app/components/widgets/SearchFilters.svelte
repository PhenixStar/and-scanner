<script context="module" lang="ts">
    import { colors } from '~/variables';
    import { lc } from '~/helpers/locale';
    import { DocFolder, Tag } from '~/models/OCRDocument';
    import { documentsService } from '~/services/documents';

    export interface SearchFilterOptions {
        createdDateFrom?: number;
        createdDateTo?: number;
        modifiedDateFrom?: number;
        modifiedDateTo?: number;
        tags?: string[];
        folder?: DocFolder;
    }
</script>

<script lang="ts">
    let { colorBackground, colorOnSurface, colorOutline, colorPrimary, colorSurfaceContainer } = $colors;
    $: ({ colorBackground, colorOnSurface, colorOutline, colorPrimary, colorSurfaceContainer } = $colors);

    export let visible = false;
    export let onApplyFilters: (filters: SearchFilterOptions) => void = () => {};

    // Filter state
    let createdDateFrom: number = undefined;
    let createdDateTo: number = undefined;
    let modifiedDateFrom: number = undefined;
    let modifiedDateTo: number = undefined;
    let selectedTags: string[] = [];
    let selectedFolder: DocFolder = undefined;

    // Available options (would be populated from services in a real implementation)
    let availableTags: Tag[] = [];
    let availableFolders: DocFolder[] = [];

    // Load available options
    async function loadOptions() {
        try {
            if (documentsService.started) {
                // Get available tags
                const tagRepo = (documentsService as any).tagRepository;
                if (tagRepo) {
                    availableTags = await tagRepo.search();
                }

                // Get available folders
                const folderRepo = (documentsService as any).foldersRepository;
                if (folderRepo) {
                    availableFolders = await folderRepo.search();
                }
            }
        } catch (e) {
            console.error('Error loading filter options:', e);
        }
    }

    export function show() {
        visible = true;
        loadOptions();
    }

    export function hide() {
        visible = false;
    }

    function applyFilters() {
        const filters: SearchFilterOptions = {};

        if (createdDateFrom) {
            filters.createdDateFrom = createdDateFrom;
        }
        if (createdDateTo) {
            filters.createdDateTo = createdDateTo;
        }
        if (modifiedDateFrom) {
            filters.modifiedDateFrom = modifiedDateFrom;
        }
        if (modifiedDateTo) {
            filters.modifiedDateTo = modifiedDateTo;
        }
        if (selectedTags.length > 0) {
            filters.tags = selectedTags;
        }
        if (selectedFolder) {
            filters.folder = selectedFolder;
        }

        onApplyFilters(filters);
        hide();
    }

    function clearFilters() {
        createdDateFrom = undefined;
        createdDateTo = undefined;
        modifiedDateFrom = undefined;
        modifiedDateTo = undefined;
        selectedTags = [];
        selectedFolder = undefined;

        onApplyFilters({});
        hide();
    }

    function toggleTag(tagId: string) {
        const index = selectedTags.indexOf(tagId);
        if (index >= 0) {
            selectedTags = selectedTags.filter(t => t !== tagId);
        } else {
            selectedTags = [...selectedTags, tagId];
        }
    }

    function hasActiveFilters(): boolean {
        return !!(createdDateFrom || createdDateTo || modifiedDateFrom || modifiedDateTo ||
                  selectedTags.length > 0 || selectedFolder);
    }

    // Helper to format date for display
    function formatDate(timestamp: number): string {
        if (!timestamp) return '';
        const date = new Date(timestamp);
        return date.toISOString().split('T')[0];
    }

    // Handle date input changes
    function onCreatedDateFromChange(e: any) {
        const value = e.value;
        createdDateFrom = value ? new Date(value).getTime() : undefined;
    }

    function onCreatedDateToChange(e: any) {
        const value = e.value;
        createdDateTo = value ? new Date(value).getTime() : undefined;
    }

    function onModifiedDateFromChange(e: any) {
        const value = e.value;
        modifiedDateFrom = value ? new Date(value).getTime() : undefined;
    }

    function onModifiedDateToChange(e: any) {
        const value = e.value;
        modifiedDateTo = value ? new Date(value).getTime() : undefined;
    }
</script>

<gridlayout
    backgroundColor={colorBackground}
    borderColor={colorOutline}
    borderWidth={1}
    borderRadius={8}
    padding={16}
    visibility={visible ? 'visible' : 'collapse'}
>
    <scrollview>
        <stacklayout>
            <!-- Date Filters Section -->
            <label
                color={colorOnSurface}
                fontSize={16}
                fontWeight="bold"
                text={lc('date_range')}
                marginBottom={8}
                marginTop={0}
            />

            <label
                color={colorOnSurface}
                fontSize={14}
                text={lc('created_date')}
                marginBottom={4}
                marginTop={8}
            />
            <gridlayout columns="*,8,*" marginBottom={8}>
                <textfield
                    col={0}
                    borderColor={colorOutline}
                    borderWidth={1}
                    borderRadius={4}
                    color={colorOnSurface}
                    hint={lc('from')}
                    variant="outline"
                    on:dateChange={onCreatedDateFromChange}
                />
                <label col={1} text="-" verticalAlignment="middle" horizontalAlignment="center" color={colorOnSurface} />
                <textfield
                    col={2}
                    borderColor={colorOutline}
                    borderWidth={1}
                    borderRadius={4}
                    color={colorOnSurface}
                    hint={lc('to')}
                    variant="outline"
                    on:dateChange={onCreatedDateToChange}
                />
            </gridlayout>

            <label
                color={colorOnSurface}
                fontSize={14}
                text={lc('modified_date')}
                marginBottom={4}
                marginTop={8}
            />
            <gridlayout columns="*,8,*" marginBottom={8}>
                <textfield
                    col={0}
                    borderColor={colorOutline}
                    borderWidth={1}
                    borderRadius={4}
                    color={colorOnSurface}
                    hint={lc('from')}
                    variant="outline"
                    on:dateChange={onModifiedDateFromChange}
                />
                <label col={1} text="-" verticalAlignment="middle" horizontalAlignment="center" color={colorOnSurface} />
                <textfield
                    col={2}
                    borderColor={colorOutline}
                    borderWidth={1}
                    borderRadius={4}
                    color={colorOnSurface}
                    hint={lc('to')}
                    variant="outline"
                    on:dateChange={onModifiedDateToChange}
                />
            </gridlayout>

            <!-- Tags Filter Section -->
            <label
                color={colorOnSurface}
                fontSize={16}
                fontWeight="bold"
                text={lc('tags')}
                marginBottom={8}
                marginTop={16}
            />

            {#if availableTags.length > 0}
                <wraplayout marginBottom={8}>
                    {#each availableTags as tag}
                        <gridlayout
                            backgroundColor={selectedTags.includes(tag.id) ? colorPrimary : colorSurfaceContainer}
                            borderColor={colorOutline}
                            borderRadius={16}
                            borderWidth={1}
                            margin={4}
                            padding={8}
                            on:tap={() => toggleTag(tag.id)}
                        >
                            <label
                                color={selectedTags.includes(tag.id) ? colorOnSurface : colorOnSurface}
                                fontSize={12}
                                text={tag.name}
                            />
                        </gridlayout>
                    {/each}
                </wraplayout>
            {:else}
                <label
                    color={colorOnSurface}
                    fontSize={12}
                    fontStyle="italic"
                    text={lc('no_tags_available')}
                    marginBottom={8}
                />
            {/if}

            <!-- Folder Filter Section -->
            <label
                color={colorOnSurface}
                fontSize={16}
                fontWeight="bold"
                text={lc('folder')}
                marginBottom={8}
                marginTop={16}
            />

            <stacklayout marginBottom={16}>
                {#if availableFolders.length > 0}
                    {#each availableFolders as folder}
                        <gridlayout
                            backgroundColor={selectedFolder?.id === folder.id ? colorPrimary : 'transparent'}
                            borderColor={colorOutline}
                            borderRadius={4}
                            borderWidth={1}
                            marginBottom={4}
                            padding={8}
                            on:tap={() => selectedFolder = selectedFolder?.id === folder.id ? undefined : folder}
                        >
                            <label
                                color={colorOnSurface}
                                fontSize={14}
                                text={folder.name}
                            />
                        </gridlayout>
                    {/each}
                {:else}
                    <label
                        color={colorOnSurface}
                        fontSize={12}
                        fontStyle="italic"
                        text={lc('no_folders_available')}
                        marginBottom={8}
                    />
                {/if}
            </stacklayout>

            <!-- Action Buttons -->
            <gridlayout columns="*,8,*" marginTop={16}>
                <mdbutton
                    col={0}
                    backgroundColor={colorSurfaceContainer}
                    color={colorOnSurface}
                    text={lc('clear')}
                    variant="outlined"
                    on:tap={clearFilters}
                />
                <mdbutton
                    col={2}
                    backgroundColor={colorPrimary}
                    color={colorOnSurface}
                    text={lc('apply')}
                    variant="flat"
                    on:tap={applyFilters}
                />
            </gridlayout>
        </stacklayout>
    </scrollview>
</gridlayout>
