# DayBasket for iPhone and iPad — free PWA

This is DayBasket's installable iOS web app, not a signed native IPA or an App Store listing. It uses the same HTTPS storefront, catalog, checkout and admin backend. No Apple Developer subscription is required for the Safari home-screen installation.

## Install after the Netlify v1.7.0 deployment

1. Open [DayBasket](https://day-basket.netlify.app/) in Safari on your iPhone or iPad.
2. Open the Share menu and choose **Add to Home Screen**. If offered, enable **Open as Web App**.
3. Tap **Add** and open the DayBasket icon from your Home Screen.

The new PWA install banner, icon and app manifest become available once the corresponding GitHub main deployment is published. If the previous version of the site is still live, trigger a deployment from the Netlify project first.

## PWA source in this repository

- [Web app manifest](../dist/manifest.webmanifest)
- [Install prompt and instructions](../dist/pwa.js)
- [Service worker](../dist/sw.js)
- [Offline screen](../dist/offline.html)
- [Apple home screen icon](../dist/assets/apple-touch-icon.png)
- [Online storefront](../dist/index.html)

The standalone app requires internet for live catalog, prices, checkout and order history. It does not cache private API or admin data. Safari and installed app guest sessions may differ. No native IPA, app-store submission, real payments or courier dispatch are included.

## Optional native iOS project (future signing)

[Open DayBasket.xcodeproj](DayBasket.xcodeproj) on a Mac with a current version of Xcode. The source is a UIKit + WKWebView shell for the same online DayBasket storefront with standard TLS checks, exact HTTPS origin validation, Safari for user-initiated external HTTPS links, native progress/retry UI, persistent website data, and no JavaScript bridge. It targets iOS/iPadOS 15.0+ and uses the DayBasket icon. Location access is optional and requires consent. There is no embedded customer data, payment secret, or Apple signing identity.

To test the native app, select a simulator in Xcode. For a physical iPhone, sign in to Xcode with your own Apple Account, select your signing team and register or change the bundle identifier if needed. Apple restricts installable distribution to signed and provisioned devices or authorized distribution channels. An exported IPA for public download still cannot be installed on arbitrary devices merely because the file is publicly hosted. See [Apple's distribution guide](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices).

The project files are prepared but have not been compiled in Xcode or tested on a physical device: the current build computer is Linux, and no Mac or Apple signing account is available. No unsigned or fake IPA is included. You can use the free PWA instead without Apple Developer enrollment.
