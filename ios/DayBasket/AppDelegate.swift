import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = StoreViewController()
        window.tintColor = UIColor(red: 0.89, green: 0.43, blue: 0.36, alpha: 1)
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}
