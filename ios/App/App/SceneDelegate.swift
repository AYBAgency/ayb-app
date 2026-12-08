import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = AYBViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// De app schuift nooit links of rechts: de webview mag alleen op en neer bewegen.
class AYBViewController: CAPBridgeViewController {
    private var lock: NSKeyValueObservation?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let sv = webView?.scrollView else { return }
        sv.alwaysBounceHorizontal = false
        sv.showsHorizontalScrollIndicator = false
        if #available(iOS 17.4, *) { sv.bouncesHorizontally = false }
        // wat er ook breder zou zijn dan het scherm: zijwaarts blijft altijd op 0
        lock = sv.observe(\.contentOffset, options: [.new]) { sv, _ in
            if sv.contentOffset.x != 0 { sv.contentOffset = CGPoint(x: 0, y: sv.contentOffset.y) }
        }
    }

    deinit { lock?.invalidate() }
}
