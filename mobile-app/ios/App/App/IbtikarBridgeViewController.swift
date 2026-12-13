import UIKit
import WebKit
import Capacitor

final class IbtikarBridgeViewController: CAPBridgeViewController {
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        let source = "document.addEventListener('DOMContentLoaded', function () { document.documentElement.dataset.nativePlatform = 'ios'; });"
        configuration.userContentController.addUserScript(WKUserScript(
            source: source,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        return configuration
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        let background = UIColor(red: 246 / 255, green: 247 / 255, blue: 242 / 255, alpha: 1)
        view.backgroundColor = background
        webView?.backgroundColor = background
        webView?.scrollView.backgroundColor = background
        webView?.scrollView.keyboardDismissMode = .interactive
    }
}
