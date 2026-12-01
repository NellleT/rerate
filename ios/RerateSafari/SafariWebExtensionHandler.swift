import SafariServices

/// Safari requires a principal class for every web extension. The extension
/// never messages the app (everything happens in Safari), so there is
/// nothing to answer.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        context.completeRequest(returningItems: nil)
    }
}
