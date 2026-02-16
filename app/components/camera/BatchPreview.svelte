<script context="module" lang="ts">
    import { CollectionView } from '@nativescript-community/ui-collectionview';
    import { ApplicationSettings, ContentView, ObservableArray, Page, StackLayout } from '@nativescript/core';
    import { showError } from '@shared/utils/showError';
    import { Template } from '@nativescript-community/svelte-native/components';
    import { NativeViewElementNode } from '@nativescript-community/svelte-native/dom';
    import { showBottomSheet } from '@nativescript-community/ui-material-bottomsheet/svelte';
    import CActionBar from '~/components/common/CActionBar.svelte';
    import PageIndicator from '~/components/common/PageIndicator.svelte';
    import SelectedIndicator from '~/components/common/SelectedIndicator.svelte';
    import SelectionToolbar from '~/components/common/SelectionToolbar.svelte';
    import { l, lc } from '~/helpers/locale';
    import { PageData } from '~/models/OCRDocument';
    import { ocrService } from '~/services/ocr';
    import {
        DEFAULT_NB_COLUMNS_VIEW,
        DEFAULT_NB_COLUMNS_VIEW_LANDSCAPE,
        SETTINGS_NB_COLUMNS_VIEW,
        SETTINGS_NB_COLUMNS_VIEW_LANDSCAPE,
        TRANSFORMS_SPLIT
    } from '~/utils/constants';
    import { colors, fontScale, isLandscape, screenHeightDips, screenWidthDips } from '~/variables';
    import { closeModal } from '@nativescript-community/svelte-native';
    import { confirm } from '@nativescript-community/ui-material-dialogs';
    import { MatricesTypes } from '~/utils/color_matrix';
    import { showSnackMessage, updateSnackMessage, hideSnackMessage } from '~/utils/ui';

    const rowMargin = 8;

    interface Item {
        pageData: PageData;
        selected: boolean;
        index: number;
    }
</script>

<script lang="ts">
    // technique for only specific properties to get updated on store change
    $: ({ colorBackground, colorError, colorOnSurfaceVariant, colorOutline, colorPrimary, colorSurface, colorSurfaceContainer, colorSurfaceContainerHigh } = $colors);

    export let pages: PageData[];
    export let documentName: string = '';

    let collectionView: NativeViewElementNode<CollectionView>;
    let page: NativeViewElementNode<Page>;
    let fabHolder: NativeViewElementNode<StackLayout>;
    let nbSelected = 0;
    let selectionMode = false;

    let nbColumns = updateColumns($isLandscape);

    function updateColumns(isLandscape: boolean) {
        return isLandscape
            ? ApplicationSettings.getNumber(SETTINGS_NB_COLUMNS_VIEW_LANDSCAPE, DEFAULT_NB_COLUMNS_VIEW_LANDSCAPE)
            : ApplicationSettings.getNumber(SETTINGS_NB_COLUMNS_VIEW, DEFAULT_NB_COLUMNS_VIEW);
    }
    $: nbColumns = updateColumns($isLandscape);
    $: colWidth = 100 / nbColumns + '%';
    $: itemHeight = ($isLandscape ? screenHeightDips : screenWidthDips) / nbColumns - rowMargin * nbColumns + 140;

    // Initialize items from pages
    let items = new ObservableArray<Item>();
    $: {
        items = new ObservableArray(pages.map((pageData, index) => ({ selected: false, pageData, index })));
    }

    // Update items when pages change
    $: if (pages) {
        refreshItems();
    }

    function refreshItems() {
        const newItems = pages.map((pageData, index) => {
            const existingItem = items.getItem?.(index);
            return {
                selected: existingItem?.selected || false,
                pageData,
                index
            } as Item;
        });
        items = new ObservableArray(newItems);
    }

    // Handle selection
    function onItemTap(item: Item, e: any) {
        // Only allow selection when in selection mode or items already selected
        if (!selectionMode && nbSelected === 0) {
            return;
        }

        // Enter selection mode if not already in it
        if (!selectionMode && nbSelected > 0) {
            selectionMode = true;
        }

        if (item.selected) {
            // Deselect
            items.some((d, index) => {
                if (d === item) {
                    nbSelected--;
                    d.selected = false;
                    items.setItem(index, d);
                    return true;
                }
            });
            // Exit selection mode if no items selected
            if (nbSelected === 0) {
                selectionMode = false;
            }
        } else {
            // Select
            items.some((d, index) => {
                if (d === item) {
                    nbSelected++;
                    d.selected = true;
                    items.setItem(index, d);
                    return true;
                }
            });
        }
    }

    function getSelectedItems(): Item[] {
        const selected: Item[] = [];
        items.forEach((item) => {
            if (item.selected) {
                selected.push(item);
            }
        });
        return selected;
    }

    function unselectAll() {
        nbSelected = 0;
        selectionMode = false;
        items.forEach((item, index) => {
            if (item.selected) {
                item.selected = false;
                items.setItem(index, item);
            }
        });
    }

    function selectAll() {
        selectionMode = true;
        nbSelected = items.length;
        items.forEach((item, index) => {
            item.selected = true;
            items.setItem(index, item);
        });
    }

    function toggleSelectionMode() {
        selectionMode = !selectionMode;
        if (!selectionMode) {
            unselectAll();
        }
    }

    // Handle reordering
    async function onItemReordered(e: any) {
        const view = (e.view as ContentView).content;
        view.animate({ duration: 100, opacity: 1, scale: { x: 1, y: 1 } });
        try {
            const fromIndex = e.index;
            const toIndex = e.data?.targetIndex ?? e.toIndex;
            if (fromIndex !== toIndex) {
                // Reorder the pages array
                const movedPage = pages.splice(fromIndex, 1)[0];
                pages.splice(toIndex, 0, movedPage);
                // Refresh items to match new order
                refreshItems();
                // Refresh the collection view
                collectionView?.nativeView?.refreshVisibleItems();
            }
        } catch (error) {
            showError(error);
        }
    }

    // Delete selected pages
    async function deleteSelectedPages() {
        try {
            const selectedItems = getSelectedItems();
            if (selectedItems.length === 0) {
                return;
            }

            const result = await confirm({
                title: lc('delete'),
                message: lc('confirm_delete_pages', selectedItems.length),
                okButtonText: lc('delete'),
                cancelButtonText: lc('cancel')
            });

            if (result) {
                const indicesToDelete = selectedItems.map((item) => item.index).sort((a, b) => b - a);
                indicesToDelete.forEach((index) => {
                    pages.splice(index, 1);
                });
                // Exit selection mode after deletion
                selectionMode = false;
                nbSelected = 0;
                refreshItems();
                // Refresh the collection view to reflect changes
                collectionView?.nativeView?.refreshVisibleItems();
            }
        } catch (err) {
            showError(err);
        }
    }

    // Handle selection toolbar actions
    $: selectionToolbarOptions = [
        {
            icon: 'mdi-auto-fix',
            id: 'transform',
            label: lc('transform_images')
        },
        {
            icon: 'mdi-text-recognition',
            id: 'ocr',
            label: lc('ocr_document')
        },
        {
            icon: 'mdi-select-all',
            id: 'select_all',
            label: lc('select_all')
        },
        {
            icon: 'mdi-delete',
            id: 'delete',
            label: lc('delete')
        }
    ];

    function getSelectionToolbarOptions() {
        return selectionToolbarOptions;
    }

    async function handleSelectionAction(event: { action: string }) {
        switch (event.action) {
            case 'select_all':
                if (nbSelected === items.length) {
                    unselectAll();
                } else {
                    selectAll();
                }
                break;
            case 'transform':
                await transformSelectedPages();
                break;
            case 'ocr':
                await runOCROnSelectedPages();
                break;
            case 'delete':
                await deleteSelectedPages();
                break;
        }
    }

    // Save and close
    async function saveAndClose() {
        try {
            closeModal(pages);
        } catch (err) {
            showError(err);
        }
    }

    // Cancel
    async function cancel() {
        try {
            const result = await confirm({
                title: lc('cancel'),
                message: lc('confirm_cancel_batch'),
                okButtonText: lc('yes'),
                cancelButtonText: lc('no')
            });
            if (result) {
                closeModal(undefined);
            }
        } catch (err) {
            showError(err);
        }
    }

    // Add more pages (go back to camera)
    async function addMorePages() {
        try {
            // Return special value to indicate user wants to add more pages
            closeModal(null);
        } catch (err) {
            showError(err);
        }
    }

    // Transform selected pages
    async function transformSelectedPages() {
        try {
            const TransformPagesBottomSheet = (await import('~/components/common/TransformPagesBottomSheet.svelte')).default;
            const updateOptions = await showBottomSheet({
                view: TransformPagesBottomSheet,
                skipCollapsedState: true
            });

            if (updateOptions) {
                const { transforms, colorType, colorMatrix, brightness, contrast } = updateOptions;

                // Get pages to transform (selected pages or all if none selected)
                const pagesToTransform = nbSelected > 0 ? getSelectedItems() : items;

                // Apply transforms to each page
                for (const item of pagesToTransform) {
                    const pageData = item.pageData;
                    // Apply transforms (convert array to string with | separator)
                    if (transforms && transforms.length > 0) {
                        pageData.transforms = transforms.join(TRANSFORMS_SPLIT);
                    } else {
                        pageData.transforms = '';
                    }
                    // Apply color type
                    if (colorType) {
                        pageData.colorType = colorType as MatricesTypes;
                    }
                    // Apply color matrix
                    if (colorMatrix) {
                        pageData.colorMatrix = colorMatrix;
                    }
                    // Apply brightness
                    if (brightness !== undefined) {
                        pageData.brightness = brightness;
                    }
                    // Apply contrast
                    if (contrast !== undefined) {
                        pageData.contrast = contrast;
                    }
                }

                // Refresh the items to reflect changes
                refreshItems();
                // Refresh the collection view
                collectionView?.nativeView?.refreshVisibleItems();
            }
        } catch (err) {
            showError(err);
        }
    }

    // Run OCR on selected pages
    async function runOCROnSelectedPages() {
        try {
            // Show OCR settings bottom sheet
            const OCRSettingsBottomSheet = (await import('~/components/ocr/OCRSettingsBottomSheet.svelte')).default;
            const shouldStart = await showBottomSheet({
                view: OCRSettingsBottomSheet,
                skipCollapsedState: true,
                props: {}
            });

            if (!shouldStart) {
                return;
            }

            // Get pages to OCR (selected pages or all if none selected)
            const pagesToOCR = nbSelected > 0 ? getSelectedItems() : items;
            const totalPages = pagesToOCR.length;

            showSnackMessage({
                text: lc('ocr_computing_document', 0),
                progress: 0
            });

            // Run OCR on each page
            for (let i = 0; i < pagesToOCR.length; i++) {
                const item = pagesToOCR[i];
                const pageData = item.pageData;
                const imagePath = pageData.imagePath || pageData.sourceImagePath;

                if (!imagePath) {
                    continue;
                }

                try {
                    const ocrData = await ocrService.ocrImage({
                        imagePath,
                        onProgress: (progress: number) => {
                            const totalProgress = Math.round(((i + progress / 100) / totalPages) * 100);
                            updateSnackMessage({
                                text: lc('ocr_computing_document', totalProgress),
                                progress: totalProgress
                            });
                        }
                    });

                    // Store OCR data in the page
                    pageData.ocrData = ocrData;
                } catch (err) {
                    console.error('OCR error for page', item.index, err);
                }
            }

            // Refresh the items to reflect changes
            refreshItems();
            // Refresh the collection view
            collectionView?.nativeView?.refreshVisibleItems();

            hideSnackMessage();
        } catch (err) {
            hideSnackMessage();
            showError(err);
        }
    }

    // Animate FAB visibility when selection changes
    $: if (fabHolder?.nativeView) {
        fabHolder.nativeView.animate({
            opacity: nbSelected > 0 || selectionMode ? 0 : 1,
            duration: 200
        });
    }
</script>

<page bind:this={page} id="batchPreview" actionBarHidden={true}>
    <gridlayout class="pageContent" rows="auto,*">
        <collectionview
            bind:this={collectionView}
            id="preview"
            {colWidth}
            {items}
            ios:autoReloadItemOnLayout={true}
            reorderEnabled={true}
            rowHeight={itemHeight}
            on:itemReordered={onItemReordered}>
            <Template let:index let:item>
                <gridlayout
                    backgroundColor={colorSurfaceContainerHigh}
                    borderColor={colorOutline}
                    borderRadius={12}
                    borderWidth={0}
                    margin={8}
                    padding={10}
                    rippleColor={colorSurface}
                    rows={`*,${40 * $fontScale}`}
                    on:tap={(e) => onItemTap(item, e)}>
                    <image
                        borderRadius={12}
                        decodeWidth={itemHeight}
                        horizontalAlignment="center"
                        src={item.pageData.imagePath || item.pageData.sourceImagePath}
                        stretch="aspectFit"
                        verticalAlignment="center" />
                    <canvaslabel color={colorOnSurfaceVariant} fontSize={14 * $fontScale} padding="10 0 0 0" row={1}>
                        <cspan text={`Page ${index + 1}`} textAlignment="left" verticalAlignment="bottom" />
                    </canvaslabel>
                    <SelectedIndicator rowSpan={2} selected={item.selected} />
                    <PageIndicator rowSpan={2} scale={$fontScale} text={index + 1} />
                </gridlayout>
            </Template>
        </collectionview>

        <stacklayout bind:this={fabHolder} class="fabHolder" orientation="horizontal">
            <mdbutton class="fab" text="mdi-plus" verticalAlignment="center" on:tap={addMorePages} />
            <mdbutton class="fab" text="mdi-check" verticalAlignment="center" on:tap={saveAndClose} />
        </stacklayout>

        <CActionBar
            forceCanGoBack={nbSelected > 0}
            onGoBack={nbSelected ? unselectAll : cancel}
            title={nbSelected ? lc('selected', nbSelected) : (documentName || lc('batch_preview'))}>
            {#if !nbSelected}
                <mdbutton class="actionBarButton" text={selectionMode ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'} variant="text" on:tap={toggleSelectionMode} />
            {/if}
        </CActionBar>

        {#if nbSelected > 0}
            <SelectionToolbar onAction={handleSelectionAction} options={getSelectionToolbarOptions()} />
        {/if}
    </gridlayout>
</page>
