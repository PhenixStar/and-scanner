package com.akylas.documentscanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Point
import android.util.Log
import com.akylas.documentscanner.utils.FunctionCallback
import com.akylas.documentscanner.utils.ImageUtil
import org.json.JSONArray
import org.json.JSONObject
import kotlin.concurrent.thread

/**
 * ML-based document detector using ML Kit for document edge detection.
 * Provides both synchronous and asynchronous methods for detecting document corners.
 */
class MLDocumentDetector
@JvmOverloads
constructor(
    private val context: Context
) {
    companion object {
        private const val TAG = "MLDocumentDetector"

        /**
         * Default image size for ML processing
         */
        private const val DEFAULT_SHRUNK_IMAGE_HEIGHT = 500

        init {
            try {
                System.loadLibrary("document_detector")
            } catch (exception: Exception) {
                Log.e(TAG, "Failed to load document_detector library", exception)
            }
        }
    }

    /**
     * Callback interface for ML detection results
     */
    interface MLDetectionCallback {
        fun onMLDetectionResult(corners: List<List<Point>>?)
        fun onMLDetectionError(exception: Exception)
    }

    /**
     * Detect document corners from a bitmap using ML-based detection.
     * This is a synchronous method that blocks the calling thread.
     *
     * @param bitmap The source image bitmap
     * @param shrunkImageHeight Target height for image processing (default 500)
     * @param imageRotation Image rotation in degrees (default 0)
     * @param options Optional detection options as JSON string
     * @return JSON string containing detected document corners, or null if no document found
     */
    @JvmOverloads
    fun detectDocumentCornersSync(
        bitmap: Bitmap,
        shrunkImageHeight: Double = DEFAULT_SHRUNK_IMAGE_HEIGHT.toDouble(),
        imageRotation: Int = 0,
        options: String? = null
    ): String? {
        return try {
            // Use native implementation as primary detector
            val result = nativeMLScanJSON(
                bitmap,
                shrunkImageHeight.toInt(),
                imageRotation,
                options
            )
            if (result.isNullOrEmpty()) {
                null
            } else {
                result
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error in ML detection", e)
            null
        }
    }

    /**
     * Detect document corners from a bitmap using ML-based detection asynchronously.
     *
     * @param bitmap The source image bitmap
     * @param callback FunctionCallback to receive results
     * @param shrunkImageHeight Target height for image processing (default 500)
     * @param imageRotation Image rotation in degrees (default 0)
     * @param options Optional detection options as JSON string
     */
    @JvmOverloads
    fun detectDocumentCorners(
        bitmap: Bitmap,
        callback: FunctionCallback,
        shrunkImageHeight: Double = DEFAULT_SHRUNK_IMAGE_HEIGHT.toDouble(),
        imageRotation: Int = 0,
        options: String? = null
    ) {
        thread(start = true) {
            try {
                val result = detectDocumentCornersSync(bitmap, shrunkImageHeight, imageRotation, options)
                callback.onResult(null, result)
            } catch (e: Exception) {
                callback.onResult(e, null)
            }
        }
    }

    /**
     * Detect document corners from a file using ML-based detection asynchronously.
     *
     * @param context Android context
     * @param src Path to the source image file
     * @param callback FunctionCallback to receive results
     * @param shrunkImageHeight Target height for image processing (default 300)
     * @param options Optional detection options as JSON string
     */
    @JvmOverloads
    fun detectDocumentCornersFromFile(
        context: Context,
        src: String,
        callback: FunctionCallback,
        shrunkImageHeight: Double = 300.0,
        options: String? = null
    ) {
        thread(start = true) {
            var bitmap: Bitmap? = null
            try {
                val imageSize = ImageUtil.getImageSizeSync(context, src)
                val loadingOptions = ImageUtil.LoadImageOptions(options)
                bitmap = ImageUtil.readBitmapFromFile(context, src, loadingOptions, Pair(imageSize[0], imageSize[1]))

                if (bitmap == null || bitmap.byteCount == 0) {
                    callback.onResult(ImageUtil.ImageNotFoundException(src), null)
                    return@thread
                }

                var scale = 1.0
                if (imageSize[2] % 180 != 0) {
                    scale = imageSize[0].toDouble() / bitmap.height
                } else {
                    scale = imageSize[0].toDouble() / bitmap.width
                }

                val adjustedShrunkHeight = if (scale != 1.0) 0.0 else shrunkImageHeight

                val result = detectDocumentCornersSync(bitmap, adjustedShrunkHeight, 0, options)
                callback.onResult(null, result)
            } catch (e: Exception) {
                callback.onResult(e, null)
            } finally {
                bitmap?.recycle()
            }
        }
    }

    /**
     * Process multiple documents from a single image.
     *
     * @param bitmap The source image bitmap
     * @param callback FunctionCallback to receive results
     * @param shrunkImageHeight Target height for image processing
     * @param imageRotation Image rotation in degrees
     * @param options Optional detection options as JSON string
     */
    @JvmOverloads
    fun detectMultipleDocuments(
        bitmap: Bitmap,
        callback: FunctionCallback,
        shrunkImageHeight: Double = DEFAULT_SHRUNK_IMAGE_HEIGHT.toDouble(),
        imageRotation: Int = 0,
        options: String? = null
    ) {
        thread(start = true) {
            try {
                val result = detectDocumentCornersSync(bitmap, shrunkImageHeight, imageRotation, options)
                callback.onResult(null, result)
            } catch (e: Exception) {
                callback.onResult(e, null)
            }
        }
    }

    /**
     * Parse the JSON result from ML detection into a list of point lists.
     *
     * @param jsonResult JSON string from detection
     * @return List of document corners (each corner is a list of 4 Points)
     */
    fun parseDetectionResult(jsonResult: String?): List<List<Point>>? {
        if (jsonResult.isNullOrEmpty()) {
            return null
        }

        return try {
            val jsonArray = JSONArray(jsonResult)
            val result = mutableListOf<List<Point>>()

            for (i in 0 until jsonArray.length()) {
                val docArray = jsonArray.getJSONArray(i)
                val points = mutableListOf<Point>()

                for (j in 0 until docArray.length()) {
                    val pointArray = docArray.getJSONArray(j)
                    points.add(
                        Point(
                            pointArray.getInt(0),
                            pointArray.getInt(1)
                        )
                    )
                }

                if (points.size == 4) {
                    result.add(points)
                }
            }

            if (result.isEmpty()) null else result
        } catch (e: Exception) {
            Log.e(TAG, "Error parsing detection result", e)
            null
        }
    }

    /**
     * Convert detection result to JSON string.
     *
     * @param points List of document corners
     * @return JSON string representation
     */
    fun pointsToJSON(points: List<List<Point>>): String {
        val jsonArray = JSONArray()

        points.forEach { cornerPoints ->
            val cornerArray = JSONArray()
            cornerPoints.forEach { point ->
                val pointArray = JSONArray()
                pointArray.put(point.x)
                pointArray.put(point.y)
                cornerArray.put(pointArray)
            }
            jsonArray.put(cornerArray)
        }

        return jsonArray.toString()
    }

    /**
     * Native method for ML-enhanced document scanning.
     * This uses the underlying OpenCV-based detector with ML preprocessing.
     */
    private external fun nativeMLScanJSON(
        srcBitmap: Bitmap,
        shrunkImageHeight: Int,
        imageRotation: Int,
        options: String?
    ): String?
}
