# PixelMatch FYP evaluation guide

[Download the signed Android demo](https://github.com/haisumshahzaib-source/PixelMatch/releases/download/fyp-v1.0.1/PixelMatch-FYP-Firebase.apk) · [Check the API](https://pixelmatch-backend-production.up.railway.app/api/v1/health)

## Install the Android demo

1. Use an Android device running Android 7.0 or later with internet access and Google Play services. The APK includes ARM64, ARMv7 and x86-64 builds.
2. Download PixelMatch-FYP-Firebase.apk from the linked release. If an earlier FYP build has a different signature, back up any local data before uninstalling it.
3. Install version 1.0.1 and allow notifications when prompted. The app uses the hosted demo database. Use a dedicated evaluation account for sign-in.

SHA-256 `9751a2eb08987cb558388d7ec7b5ad4728f9b281bf470c4c7fe12dd039f3a51a`

## Evaluation scope

The demo uses simulated payments. Use only test data. Email OTP delivery requires a configured mail provider. New account verification and password reset may be unavailable until the provider is connected. Firebase passed a server-side dry run. Physical device delivery remains unverified.

The [Android integration test](https://github.com/haisumshahzaib-source/PixelMatch/actions/runs/52584187777) used an emulator and a disposable API database for client login, booking creation and retrieval. The [backend tests](https://github.com/haisumshahzaib-source/PixelMatch/actions/runs/52584805530) cover signup, login, reset, concurrent bookings and API checks. The private AI service runs YOLOv8n behind the authenticated API.

## Source and build

[Consolidated source](https://github.com/haisumshahzaib-source/PixelMatch/tree/submission/fyp-v1.0.1) includes the Flutter app, Node.js backend, Python AI service and React admin interface. See [architecture](architecture.md), [deployment](DEPLOYMENT.md), [testing](testing-and-verification.md) and [operations](RUNBOOK.md). The repository README covers local setup.

For the Android demo, use JDK 17 and Flutter 3.38.10. Configure the Firebase Android app for `com.pixelmatch.pixelmatch_mobile.fyp` and place your own client configuration in `mobile/android/app/google-services.json`. Supply your own signing credentials using KEYSTORE_FILE, KEYSTORE_PASSWORD, KEY_ALIAS and KEY_PASSWORD. Set FYP_ANDROID_DEMO=true in the build environment. From the mobile directory run

```sh
flutter pub get
flutter build apk --release --build-name=1.0.1 --build-number=2 --dart-define=API_BASE_URL=https://pixelmatch-backend-production.up.railway.app/api/v1
```

The deployed API uses NODE_ENV=production, PIXELMATCH_PROFILE=fyp-demo and PAYMENTS_MODE=demo. The AI service uses the Dockerfile in ai-service. Configure AI_SERVICE_URL on the backend and a shared AI_SERVICE_API_KEY on both services. Keep database, Firebase Admin, mail and signing credentials outside Git.
