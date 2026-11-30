import Compression
import Foundation

/// Just enough of a ZIP reader for Letterboxd's export archive.
/// Handles "stored" and "deflate" entries; inflating is done by Apple's
/// Compression framework (COMPRESSION_ZLIB is raw DEFLATE), so no dependencies.
struct ZipArchive {
    struct Entry {
        let name: String
        let method: Int
        let compressedSize: Int
        let size: Int
        let offset: Int
    }

    enum Failure: Error {
        case notZip, corrupted, unsupported
    }

    let entries: [Entry]
    private let bytes: [UInt8]

    init(data: Data) throws {
        let b = [UInt8](data)
        bytes = b
        guard b.count >= 22 else { throw Failure.notZip }

        // The "end of central directory" record sits at the very end (plus an optional comment).
        var end = -1
        var i = b.count - 22
        while i >= max(0, b.count - 22 - 0xFFFF) {
            if Self.u32(b, i) == 0x0605_4B50 { end = i; break }
            i -= 1
        }
        guard end >= 0 else { throw Failure.notZip }

        // Sizes are read from the central directory, so archives written with
        // trailing "data descriptors" (sizes zeroed in the local header) work too.
        var entries: [Entry] = []
        var p = Self.u32(b, end + 16)
        for _ in 0..<Self.u16(b, end + 10) {
            guard p + 46 <= b.count, Self.u32(b, p) == 0x0201_4B50 else { throw Failure.corrupted }
            let nameLength = Self.u16(b, p + 28)
            guard p + 46 + nameLength <= b.count else { throw Failure.corrupted }

            entries.append(Entry(
                name: String(decoding: b[(p + 46)..<(p + 46 + nameLength)], as: UTF8.self),
                method: Self.u16(b, p + 10),
                compressedSize: Self.u32(b, p + 20),
                size: Self.u32(b, p + 24),
                offset: Self.u32(b, p + 42)
            ))
            p += 46 + nameLength + Self.u16(b, p + 30) + Self.u16(b, p + 32)
        }
        self.entries = entries
    }

    func contents(of entry: Entry) throws -> Data {
        let o = entry.offset
        guard o + 30 <= bytes.count, Self.u32(bytes, o) == 0x0403_4B50 else { throw Failure.corrupted }

        let start = o + 30 + Self.u16(bytes, o + 26) + Self.u16(bytes, o + 28)
        guard start + entry.compressedSize <= bytes.count else { throw Failure.corrupted }
        let packed = Array(bytes[start..<(start + entry.compressedSize)])

        switch entry.method {
        case 0:
            return Data(packed)
        case 8:
            guard entry.size > 0 else { return Data() }
            guard !packed.isEmpty else { throw Failure.corrupted }
            var output = [UInt8](repeating: 0, count: entry.size)
            let written = packed.withUnsafeBufferPointer { source in
                output.withUnsafeMutableBufferPointer { destination in
                    compression_decode_buffer(
                        destination.baseAddress!, entry.size,
                        source.baseAddress!, packed.count,
                        nil, COMPRESSION_ZLIB
                    )
                }
            }
            guard written == entry.size else { throw Failure.corrupted }
            return Data(output)
        default:
            throw Failure.unsupported
        }
    }

    // Little-endian integers.
    private static func u16(_ b: [UInt8], _ i: Int) -> Int {
        guard i >= 0, i + 1 < b.count else { return 0 }
        return Int(b[i]) | Int(b[i + 1]) << 8
    }

    private static func u32(_ b: [UInt8], _ i: Int) -> Int {
        u16(b, i) | u16(b, i + 2) << 16
    }
}
