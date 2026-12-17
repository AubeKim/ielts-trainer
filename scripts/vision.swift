import Foundation
import CoreGraphics
import Vision
struct Line: Codable {
    let text: String
    let x,y,w,h: CGFloat
    let confidence: Float
}
func extract(_ pdf: CGPDFDocument, _ index:Int, _ destination:URL, scale:CGFloat) throws {
    guard let page=pdf.page(at:index) else {return}
    let box=page.getBoxRect(.cropBox)
    let w=Int(box.width*scale), h=Int(box.height*scale)
    let canvas=CGRect(x:0,y:0,width:w,height:h)
    guard let ctx=CGContext(data:nil, width:w, height:h, bitsPerComponent:8,bytesPerRow:0,space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {return}
    ctx.setFillColor(red:1,green:1,blue:1,alpha:1)
    ctx.fill(canvas)
    ctx.scaleBy(x:CGFloat(w)/box.width, y:CGFloat(h)/box.height)
    ctx.translateBy(x:-box.minX, y:-box.minY)
    ctx.drawPDFPage(page)
    guard let pix=ctx.makeImage() else {return}
    let request=VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.recognitionLanguages = ["en-GB","en-US"]
    request.minimumTextHeight=0.005
    try VNImageRequestHandler(cgImage:pix,options:[:]).perform([request])
    let output=[Line]((request.results ?? []).compactMap { obs in
        guard let match=obs.topCandidates(1).first else{return nil}
        let b=obs.boundingBox
        return Line(text:match.string,x:b.minX,y:1-b.maxY,w:b.width,h:b.height,confidence:match.confidence)
    }).sorted(by:{$0.y < $1.y})
    let data=try JSONEncoder().encode(output)
    try data.write(to:destination,options:.atomic)
    print(index, output.count)
    fflush(stdout)
}
let args=CommandLine.arguments
if args.count<3 { print("vision SCAN.PDF OUTPUT_FOLDER [SCALE] [PAGES...]");exit(1) }
let doc=CGPDFDocument(URL(fileURLWithPath:args[1]) as CFURL)!
let scale = args.count>3 ? Double(args[3])! : 3.2
let pages = args.count>4 ? args.dropFirst(4).compactMap{Int($0)} : Array(1...doc.numberOfPages)
let out=URL(fileURLWithPath:args[2],isDirectory:true)
try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
for i in pages {
    let file=out.appendingPathComponent(String(format:"%03d.ocr.json",i))
    if FileManager.default.fileExists(atPath:file.path){continue}
    autoreleasepool {
        do {try extract(doc,i,file,scale:scale)} catch {print("Error",i,error)}
    }
}
