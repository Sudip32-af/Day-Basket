import UIKit
import WebKit

final class StoreViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let navy = UIColor(red: 24/255, green: 40/255, blue: 64/255, alpha: 1)
    private let cream = UIColor(red: 250/255, green: 248/255, blue: 245/255, alpha: 1)
    private var web: WKWebView!
    private let progress = UIProgressView(progressViewStyle: .bar)
    private let offline = UIView()
    private var observation: NSKeyValueObservation?
    private var lastTrusted = OriginPolicy.home

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = navy
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.applicationNameForUserAgent = "DayBasketNative/1.7.0"
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.scrollView.keyboardDismissMode = .interactive
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        progress.translatesAutoresizingMaskIntoConstraints = false
        progress.progressTintColor = UIColor(red: 0.89, green: 0.43, blue: 0.36, alpha: 1)
        progress.trackTintColor = .clear
        view.addSubview(web)
        view.addSubview(progress)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: safe.topAnchor), web.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: safe.leadingAnchor), web.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            progress.topAnchor.constraint(equalTo: web.topAnchor), progress.leadingAnchor.constraint(equalTo: web.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: web.trailingAnchor)
        ])
        createOfflinePanel()
        observation = web.observe(\.estimatedProgress, options: [.new]) { [weak self] value, _ in
            guard let self = self, self.offline.isHidden else { return }
            self.progress.setProgress(Float(value.estimatedProgress), animated: true)
            self.progress.isHidden = value.estimatedProgress >= 1
        }
        retry()
    }

    private func createOfflinePanel() {
        offline.translatesAutoresizingMaskIntoConstraints = false
        offline.backgroundColor = cream
        view.addSubview(offline)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            offline.topAnchor.constraint(equalTo: safe.topAnchor), offline.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            offline.leadingAnchor.constraint(equalTo: safe.leadingAnchor), offline.trailingAnchor.constraint(equalTo: safe.trailingAnchor)
        ])
        let title = UILabel()
        title.text = "DayBasket is offline"
        title.font = .preferredFont(forTextStyle: .title1)
        title.textColor = navy
        title.numberOfLines = 0
        title.textAlignment = .center
        let message = UILabel()
        message.text = "Reconnect to view current products, stock, checkout and orders."
        message.numberOfLines = 0
        message.font = .preferredFont(forTextStyle: .body)
        message.textColor = .secondaryLabel
        message.textAlignment = .center
        var cfg = UIButton.Configuration.filled()
        cfg.title = "Try again"
        cfg.baseBackgroundColor = navy
        cfg.cornerStyle = .medium
        let button = UIButton(configuration: cfg)
        button.addTarget(self, action: #selector(retry), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [title,message,button])
        stack.axis = .vertical
        stack.spacing = 18
        stack.translatesAutoresizingMaskIntoConstraints = false
        offline.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: offline.centerYAnchor),
            stack.centerXAnchor.constraint(equalTo: offline.centerXAnchor),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: offline.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(lessThanOrEqualTo: offline.trailingAnchor, constant: -24),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 440),
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
        ])
        offline.isHidden = true
    }

    @objc private func retry() {
        offline.isHidden = true
        progress.isHidden = false
        web.load(URLRequest(url: OriginPolicy.trusted(lastTrusted) ? lastTrusted : OriginPolicy.home))
    }

    private func showOffline() {
        progress.isHidden = true
        offline.isHidden = false
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        if OriginPolicy.trusted(url) {
            if navigationAction.targetFrame == nil {
                decisionHandler(.cancel)
                webView.load(navigationAction.request)
            } else {
                decisionHandler(.allow)
            }
            return
        }
        // Don't follow external redirects or allow non-HTTPS schemes inside the app.
        // Only deliberate user links may open an external HTTPS site in Safari.
        decisionHandler(.cancel)
        if navigationAction.navigationType == .linkActivated,
           (navigationAction.targetFrame?.isMainFrame ?? true),
           OriginPolicy.secureHTTPS(url), let url = url {
            UIApplication.shared.open(url, options: [:])
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.isForMainFrame && !OriginPolicy.trusted(navigationResponse.response.url) {
            decisionHandler(.cancel)
            return
        }
        if navigationResponse.isForMainFrame,
           let response = navigationResponse.response as? HTTPURLResponse, response.statusCode >= 500 {
            decisionHandler(.cancel)
            showOffline()
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let url = webView.url, OriginPolicy.trusted(url) { lastTrusted = url }
        offline.isHidden = true
        progress.isHidden = true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showOffline() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showOffline() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { showOffline() }
}
