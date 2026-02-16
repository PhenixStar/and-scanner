import { Observable } from '@nativescript/core';
import SqlQuery from 'kiss-orm/dist/Queries/SqlQuery';
import MiniSearch from '@shared/utils/minisearch';
import { documentsService, DocumentRepository, FolderRepository, PageRepository, TagRepository } from '~/services/documents';
import { DocFolder, OCRDocument, OCRPage, Tag } from '~/models/OCRDocument';

export const sql = SqlQuery.createFromTemplateString;

export interface SearchOptions {
    filter?: string;
    folder?: DocFolder;
    tags?: string[];
    createdDateFrom?: number;
    createdDateTo?: number;
    modifiedDateFrom?: number;
    modifiedDateTo?: number;
    order?: string;
    limit?: number;
    offset?: number;
}

export interface SearchResult {
    documents: OCRDocument[];
    total: number;
}

/**
 * SearchService provides advanced search capabilities for documents and pages.
 * Uses in-memory MiniSearch for fast fuzzy full-text search and database queries
 * for filtered/sorted results.
 */
export class SearchService extends Observable {
    private documentSearch: MiniSearch<OCRDocument>;
    private pageSearch: MiniSearch<OCRPage>;
    private initialized = false;

    constructor() {
        super();
    }

    /**
     * Initialize the search service with MiniSearch instances
     */
    async initialize(): Promise<void> {
        if (this.initialized) {
            return;
        }

        // Create MiniSearch instance for documents
        this.documentSearch = new MiniSearch<OCRDocument>({
            fields: ['name', 'nameSearch'],
            storeFields: ['id', 'name', 'createdDate', 'modifiedDate']
        });

        // Create MiniSearch instance for pages (searches OCR text and page names)
        this.pageSearch = new MiniSearch<OCRPage>({
            fields: ['name', 'nameSearch', 'ocrDataSearch'],
            storeFields: ['id', 'document_id', 'name', 'createdDate']
        });

        await this.rebuildIndexes();

        this.initialized = true;
        this.notify({ eventName: 'initialized' });
    }

    /**
     * Rebuild search indexes from the database
     */
    async rebuildIndexes(): Promise<void> {
        if (!documentsService.started) {
            return;
        }

        const { documentRepository, pageRepository } = documentsService;

        // Load all documents and pages
        const documents = await documentRepository.search();
        const pages = await pageRepository.search();

        // Add documents to search index
        this.documentSearch.addAll(
            documents.map((doc) => ({
                id: doc.id,
                name: doc.name || '',
                nameSearch: (doc as any).nameSearch || doc.name || '',
                createdDate: doc.createdDate,
                modifiedDate: doc.modifiedDate,
                ...doc
            }))
        );

        // Add pages to search index
        this.pageSearch.addAll(
            pages.map((page) => ({
                id: page.id,
                document_id: page.document_id,
                name: page.name || '',
                nameSearch: (page as any).nameSearch || page.name || '',
                ocrDataSearch: (page as any).ocrDataSearch || '',
                createdDate: page.createdDate,
                ...page
            }))
        );
    }

    /**
     * Add a document to the search index
     */
    addDocument(doc: OCRDocument): void {
        if (!this.documentSearch) {
            return;
        }
        this.documentSearch.add({
            id: doc.id,
            name: doc.name || '',
            nameSearch: (doc as any).nameSearch || doc.name || '',
            createdDate: doc.createdDate,
            modifiedDate: doc.modifiedDate,
            ...doc
        });
    }

    /**
     * Add a page to the search index
     */
    addPage(page: OCRPage): void {
        if (!this.pageSearch) {
            return;
        }
        this.pageSearch.add({
            id: page.id,
            document_id: page.document_id,
            name: page.name || '',
            nameSearch: (page as any).nameSearch || page.name || '',
            ocrDataSearch: (page as any).ocrDataSearch || '',
            createdDate: page.createdDate,
            ...page
        });
    }

    /**
     * Remove a document from the search index
     */
    removeDocument(docId: string): void {
        this.documentSearch?.remove(docId);
    }

    /**
     * Remove a page from the search index
     */
    removePage(pageId: string): void {
        this.pageSearch?.remove(pageId);
    }

    /**
     * Update a document in the search index
     */
    updateDocument(doc: OCRDocument): void {
        this.removeDocument(doc.id);
        this.addDocument(doc);
    }

    /**
     * Update a page in the search index
     */
    updatePage(page: OCRPage): void {
        this.removePage(page.id);
        this.addPage(page);
    }

    /**
     * Quick fuzzy search using MiniSearch (in-memory)
     * Useful for immediate search-as-you-type functionality
     */
    quickSearch(query: string, options: { fuzzy?: number; limit?: number } = {}): Array<{ doc?: OCRDocument; page?: OCRPage; type: 'document' | 'page' }> {
        const { fuzzy = 0.2, limit = 20 } = options;

        if (!query || query.trim().length === 0) {
            return [];
        }

        const results: Array<{ doc?: OCRDocument; page?: OCRPage; type: 'document' | 'page' }> = [];

        // Search documents
        const docResults = this.documentSearch?.search(query, { fuzzy, limit }) || [];
        for (const result of docResults) {
            results.push({
                doc: result as unknown as OCRDocument,
                type: 'document'
            });
        }

        // Search pages
        const pageResults = this.pageSearch?.search(query, { fuzzy, limit }) || [];
        for (const result of pageResults) {
            results.push({
                page: result as unknown as OCRPage,
                type: 'page'
            });
        }

        return results.slice(0, limit);
    }

    /**
     * Advanced search using database queries with full filtering capabilities
     * Combines database-level filtering with MiniSearch for best performance
     */
    async search(options: SearchOptions = {}): Promise<SearchResult> {
        const {
            filter,
            folder,
            tags,
            createdDateFrom,
            createdDateTo,
            modifiedDateFrom,
            modifiedDateTo,
            order = 'modifiedDate DESC',
            limit,
            offset = 0
        } = options;

        if (!documentsService.started) {
            return { documents: [], total: 0 };
        }

        const { documentRepository } = documentsService;

        // Use the database search with all filters
        const documents = await documentRepository.findDocuments({
            filter,
            folder,
            tags,
            createdDateFrom,
            createdDateTo,
            modifiedDateFrom,
            modifiedDateTo,
            order
        });

        // Apply pagination
        let resultDocuments = documents;
        let total = documents.length;

        if (offset > 0) {
            resultDocuments = resultDocuments.slice(offset);
        }

        if (limit && limit > 0) {
            resultDocuments = resultDocuments.slice(0, limit);
        }

        return {
            documents: resultDocuments,
            total
        };
    }

    /**
     * Search documents by name using database LIKE queries
     */
    async searchByName(nameFilter: string, options: { folder?: DocFolder; limit?: number } = {}): Promise<OCRDocument[]> {
        const { folder, limit } = options;

        return this.search({
            filter: nameFilter,
            folder,
            limit
        }).then((result) => result.documents);
    }

    /**
     * Search documents containing specific text in OCR content
     */
    async searchByOCRContent(text: string, options: { folder?: DocFolder; limit?: number } = {}): Promise<OCRDocument[]> {
        // This uses the database search which already searches OCR content
        return this.search({
            filter: text,
            folder: options.folder,
            limit: options.limit
        }).then((result) => result.documents);
    }

    /**
     * Get documents by folder
     */
    async getDocumentsByFolder(folder: DocFolder, options: { order?: string; limit?: number } = {}): Promise<OCRDocument[]> {
        return this.search({
            folder,
            order: options.order,
            limit: options.limit
        }).then((result) => result.documents);
    }

    /**
     * Get documents by tags
     */
    async getDocumentsByTags(tags: string[], options: { folder?: DocFolder; order?: string; limit?: number } = {}): Promise<OCRDocument[]> {
        return this.search({
            folder: options.folder,
            tags,
            order: options.order,
            limit: options.limit
        }).then((result) => result.documents);
    }

    /**
     * Get documents created within a date range
     */
    async getDocumentsByDateRange(
        createdDateFrom?: number,
        createdDateTo?: number,
        options: { filter?: string; folder?: DocFolder; tags?: string[]; order?: string; limit?: number } = {}
    ): Promise<OCRDocument[]> {
        return this.search({
            filter: options.filter,
            folder: options.folder,
            tags: options.tags,
            createdDateFrom,
            createdDateTo,
            order: options.order,
            limit: options.limit
        }).then((result) => result.documents);
    }

    /**
     * Get documents modified within a date range
     */
    async getDocumentsByModifiedDateRange(
        modifiedDateFrom?: number,
        modifiedDateTo?: number,
        options: { filter?: string; folder?: DocFolder; tags?: string[]; order?: string; limit?: number } = {}
    ): Promise<OCRDocument[]> {
        return this.search({
            filter: options.filter,
            folder: options.folder,
            tags: options.tags,
            modifiedDateFrom,
            modifiedDateTo,
            order: options.order,
            limit: options.limit
        }).then((result) => result.documents);
    }

    /**
     * Get all tags for autocomplete
     */
    async getAllTags(): Promise<Tag[]> {
        if (!documentsService.started) {
            return [];
        }
        return documentsService.tagRepository.search();
    }

    /**
     * Get all folders for autocomplete
     */
    async getAllFolders(): Promise<DocFolder[]> {
        if (!documentsService.started) {
            return [];
        }
        return documentsService.folderRepository.search();
    }

    /**
     * Check if the service is initialized
     */
    isInitialized(): boolean {
        return this.initialized;
    }

    /**
     * Stop the service
     */
    stop(): void {
        this.documentSearch = null;
        this.pageSearch = null;
        this.initialized = false;
    }
}

export const searchService = new SearchService();
