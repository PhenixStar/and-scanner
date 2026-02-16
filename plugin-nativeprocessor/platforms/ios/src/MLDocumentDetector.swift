import UIKit
import Vision
import CoreImage
import CoreMedia

@objcMembers
@objc(MLDocumentDetector)
class MLDocumentDetector: NSObject {

    private let processingQueue = DispatchQueue(label: "MLDocumentDetectorQueue", qos: .userInitiated)

    var minimumConfidence: Float = 0.5
    var maximumObservations: Int = 1

    override init() {
        super.init()
    }

    @objc(detectDocumentInImage:shrunkImageHeight:imageRotation:scale:options:completion:)
    func detectDocument(
        image: UIImage,
        shrunkImageHeight: CGFloat,
        imageRotation: Int,
        scale: CGFloat,
        options: String?,
        completion: @escaping ([[NSValue]]?) -> Void
    ) {
        processingQueue.async { [weak self] in
            guard let self = self else {
                completion(nil)
                return
            }

            guard let cgImage = image.cgImage else {
                completion(nil)
                return
            }

            self.performDocumentDetection(cgImage: cgImage, completion: completion)
        }
    }

    @objc(detectDocumentInPixelBuffer:shrunkImageHeight:imageRotation:scale:options:completion:)
    func detectDocument(
        pixelBuffer: CVPixelBuffer,
        shrunkImageHeight: CGFloat,
        imageRotation: Int,
        scale: CGFloat,
        options: String?,
        completion: @escaping ([[NSValue]]?) -> Void
    ) {
        processingQueue.async { [weak self] in
            guard let self = self else {
                completion(nil)
                return
            }

            self.performDocumentDetection(pixelBuffer: pixelBuffer, completion: completion)
        }
    }

    private func performDocumentDetection(cgImage: CGImage, completion: @escaping ([[NSValue]]?) -> Void) {
        guard #available(iOS 17.0, *) else {
            print("MLDocumentDetector: iOS 17.0+ required for document detection")
            completion(nil)
            return
        }

        let imageWidth = CGFloat(cgImage.width)
        let imageHeight = CGFloat(cgImage.height)

        let request = VNDetectDocumentSegmentationRequest { [weak self] request, error in
            guard let self = self else {
                completion(nil)
                return
            }

            if let error = error {
                print("MLDocumentDetector: Document detection error: \(error.localizedDescription)")
                completion(nil)
                return
            }

            guard let observations = request.results as? [VNRectangleObservation],
                  let observation = observations.first else {
                completion(nil)
                return
            }

            let points = self.convertToPoints(observation: observation, imageWidth: imageWidth, imageHeight: imageHeight)
            completion(points)
        }

        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])

        do {
            try handler.perform([request])
        } catch {
            print("MLDocumentDetector: Failed to perform document detection: \(error.localizedDescription)")
            completion(nil)
        }
    }

    private func performDocumentDetection(pixelBuffer: CVPixelBuffer, completion: @escaping ([[NSValue]]?) -> Void) {
        guard #available(iOS 17.0, *) else {
            print("MLDocumentDetector: iOS 17.0+ required for document detection")
            completion(nil)
            return
        }

        let imageWidth = CGFloat(CVPixelBufferGetWidth(pixelBuffer))
        let imageHeight = CGFloat(CVPixelBufferGetHeight(pixelBuffer))

        let request = VNDetectDocumentSegmentationRequest { [weak self] request, error in
            guard let self = self else {
                completion(nil)
                return
            }

            if let error = error {
                print("MLDocumentDetector: Document detection error: \(error.localizedDescription)")
                completion(nil)
                return
            }

            guard let observations = request.results as? [VNRectangleObservation],
                  let observation = observations.first else {
                completion(nil)
                return
            }

            let points = self.convertToPoints(observation: observation, imageWidth: imageWidth, imageHeight: imageHeight)
            completion(points)
        }

        let handler = VNImageRequestHandler(cvPixelBuffer: pixelBuffer, orientation: .up, options: [:])

        do {
            try handler.perform([request])
        } catch {
            print("MLDocumentDetector: Failed to perform document detection: \(error.localizedDescription)")
            completion(nil)
        }
    }

    private func convertToPoints(observation: VNRectangleObservation, imageWidth: CGFloat, imageHeight: CGFloat) -> [[NSValue]] {
        let topLeft = CGPoint(
            x: observation.topLeft.x * imageWidth,
            y: (1 - observation.topLeft.y) * imageHeight
        )
        let topRight = CGPoint(
            x: observation.topRight.x * imageWidth,
            y: (1 - observation.topRight.y) * imageHeight
        )
        let bottomRight = CGPoint(
            x: observation.bottomRight.x * imageWidth,
            y: (1 - observation.bottomRight.y) * imageHeight
        )
        let bottomLeft = CGPoint(
            x: observation.bottomLeft.x * imageWidth,
            y: (1 - observation.bottomLeft.y) * imageHeight
        )

        let sortedPoints = sortPointsByPosition(
            topLeft: topLeft,
            topRight: topRight,
            bottomLeft: bottomLeft,
            bottomRight: bottomRight
        )

        return [[
            NSValue(cgPoint: sortedPoints.0),
            NSValue(cgPoint: sortedPoints.1),
            NSValue(cgPoint: sortedPoints.2),
            NSValue(cgPoint: sortedPoints.3)
        ]]
    }

    private func sortPointsByPosition(topLeft: CGPoint, topRight: CGPoint, bottomLeft: CGPoint, bottomRight: CGPoint) -> (CGPoint, CGPoint, CGPoint, CGPoint) {
        let allPoints = [topLeft, topRight, bottomLeft, bottomRight]

        let sortedByY = allPoints.sorted { $0.y < $1.y }

        let topPoints = Array(sortedByY.prefix(2)).sorted { $0.x < $1.x }
        let bottomPoints = Array(sortedByY.suffix(2)).sorted { $0.x < $1.x }

        return (topPoints[0], topPoints[1], bottomPoints[0], bottomPoints[1])
    }

    @objc(detectDocumentCornersFromFile:shrunkImageHeight:imageRotation:scale:options:completion:)
    func detectDocumentCorners(
        filePath: String,
        shrunkImageHeight: CGFloat,
        imageRotation: Int,
        scale: CGFloat,
        options: String?,
        completion: @escaping ([[NSValue]]?) -> Void
    ) {
        processingQueue.async { [weak self] in
            guard let self = self else {
                completion(nil)
                return
            }

            guard #available(iOS 17.0, *) else {
                print("MLDocumentDetector: iOS 17.0+ required for document detection")
                completion(nil)
                return
            }

            guard let image = UIImage(contentsOfFile: filePath),
                  let cgImage = image.cgImage else {
                print("MLDocumentDetector: Failed to load image from file: \(filePath)")
                completion(nil)
                return
            }

            let imageWidth = CGFloat(cgImage.width)
            let imageHeight = CGFloat(cgImage.height)

            let request = VNDetectDocumentSegmentationRequest { request, error in
                if let error = error {
                    print("MLDocumentDetector: Document detection error: \(error.localizedDescription)")
                    completion(nil)
                    return
                }

                guard let observations = request.results as? [VNRectangleObservation],
                      let observation = observations.first else {
                    completion(nil)
                    return
                }

                let points = self.convertToPoints(observation: observation, imageWidth: imageWidth, imageHeight: imageHeight)
                completion(points)
            }

            let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])

            do {
                try handler.perform([request])
            } catch {
                print("MLDocumentDetector: Failed to perform document detection: \(error.localizedDescription)")
                completion(nil)
            }
        }
    }

    @objc(detectDocumentFromSampleBuffer:shrunkImageHeight:scale:options:completion:)
    func detectDocumentFromSampleBuffer(
        sampleBuffer: CMSampleBuffer,
        shrunkImageHeight: CGFloat,
        scale: CGFloat,
        options: String?,
        completion: @escaping ([[NSValue]]?) -> Void
    ) {
        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else {
            completion(nil)
            return
        }

        detectDocument(pixelBuffer: pixelBuffer, shrunkImageHeight: shrunkImageHeight, imageRotation: 0, scale: scale, options: options, completion: completion)
    }
}

extension MLDocumentDetector {

    @objc(isSupported)
    static var isSupported: Bool {
        if #available(iOS 17.0, *) {
            return true
        }
        return false
    }

    @objc(supportedFeatures)
    static var supportedFeatures: [String] {
        var features: [String] = []

        if #available(iOS 17.0, *) {
            features.append("VNDetectDocumentSegmentationRequest")
        }

        return features
    }
}
