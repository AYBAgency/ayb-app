import Vision; import CoreImage; import Foundation
let a = CommandLine.arguments, ctx = CIContext()
for i in Int(a[3])!..<Int(a[4])! { autoreleasepool {
  let n = String(format: "%04d", i)
  let img = CIImage(contentsOf: URL(fileURLWithPath: "\(a[1])/\(n).png"))!
  let r = VNGeneratePersonSegmentationRequest(); r.qualityLevel = .accurate; r.outputPixelFormat = kCVPixelFormatType_OneComponent8
  try! VNImageRequestHandler(ciImage: img).perform([r])
  let m = CIImage(cvPixelBuffer: r.results!.first!.pixelBuffer)
  let s = m.transformed(by: CGAffineTransform(scaleX: 1080/m.extent.width, y: 1920/m.extent.height))
  try! ctx.writePNGRepresentation(of: s, to: URL(fileURLWithPath: "\(a[2])/\(n).png"), format: .L8, colorSpace: CGColorSpaceCreateDeviceGray())
}}
