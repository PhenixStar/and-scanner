import { Color } from '@nativescript/core';

export * from './index.android';

export type QuadPoint = [number, number];
export type Quad = [QuadPoint, QuadPoint, QuadPoint, QuadPoint];
export type Quads = Quad[];

export interface LoadImageOptions {
    width?: number;
    height?: number;
    maxWidth?: number;
    maxHeight?: number;
    maxSize?: number;
    resizeThreshold?: number;
    autoRotate?: boolean;
}
export interface OCRData {
    text: string;
    blocks: {
        box: { x: number; y: number; width: number; height: number };
        text: string;
        confidence: number;
        fontFamily?: string;
        fontWeight?: string;
        fontStyle?: string;
        textDecoration?: string;
        fontSize?: number;
    }[];
    imageWidth: number;
    imageHeight: number;
}

export interface QRCodeSingleData {
    text: string;
    position?: Quad;
    format: string;
}
export type QRCodeData = QRCodeSingleData[];
export type ColorPaletteData = string[];

export interface DetectOptions {
    rotation: number;
    adapThresholdBlockSize: number; // 391
    adapThresholdC: number; // 53

    detectContours: number;

    textDetectDilate: number; // 0
    textMorphologyEx1: number; // 34
    textMorphologyEx2: number; // 12

    dataPath: string;
    language: string;
    dpi: string;
    pageSegMode: number;
    iteratorLevel: number;
    oem: number;
    trim: boolean;
}

export interface DetectQRCodeOptions {
    resizeThreshold?: number;
    rotation?: number;
}

export interface MLDetectionOptions {
    /** Target height for image processing (default 500) */
    shrunkImageHeight?: number;
    /** Image rotation in degrees (default 0) */
    imageRotation?: number;
    /** Enable ML-based detection (default true) */
    enableML?: boolean;
    /** Minimum confidence threshold for detection (0-1) */
    minConfidence?: number;
    /** Maximum number of documents to detect (default 1) */
    maxDocuments?: number;
}

export interface CropOptions extends LoadImageOptions {
    transforms?: string;
    saveInFolder?: string;
    fileName?: string;
    compressFormat?: string;
    compressQuality?: number;
}
export interface CornersOptions extends LoadImageOptions {
    imageRotation?: number;
    borderSize?: number;
    medianBlurValue?: number;
    bilateralFilterValue?: number;
    contoursApproxEpsilonFactor?: number;
    expectedMaxCosine?: number;
    expectedOptimalMaxCosine?: number;
    expectedAreaFactor?: number;
    areaScaleMinFactor?: number;
    minDistanceFromBorderFactor?: number;
}
export interface CropResult {
    imagePath: string;
    width: number;
    height: number;
}

export interface GenerateColorOptions {
    resizeThreshold?: number;
    colorsFilterDistanceThreshold?: number;
    colorPalette?: number;
    nbColors?: number;
}

export interface GenerateQRCodeOptions {
    margin?: number;
    color?: string | Color;
    fallbackColor?: string | Color;
}
export interface PDFImportOptions extends LoadImageOptions {
    importPDFImages?: boolean;
    compressFormat?: string;
    compressQuality?: number;
}
