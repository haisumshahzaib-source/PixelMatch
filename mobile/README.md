# PixelMatch Mobile

## Release requirements

Production Android builds must provide the Firebase project file at
`android/app/google-services.json` and a non-debug signing key through the
following environment variables or Gradle properties:

`KEYSTORE_FILE`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.

The build fails closed when these are missing. For a local, non-distributable
device smoke test only, use `-PALLOW_DEBUG_SIGNING=true` and supply a real
HTTPS API endpoint with `--dart-define=API_BASE_URL=https://.../api/v1`.

A new Flutter project.

## Getting Started

This project is a starting point for a Flutter application.

A few resources to get you started if this is your first Flutter project:

- [Learn Flutter](https://docs.flutter.dev/get-started/learn-flutter)
- [Write your first Flutter app](https://docs.flutter.dev/get-started/codelab)
- [Flutter learning resources](https://docs.flutter.dev/reference/learning-resources)

For help getting started with Flutter development, view the
[online documentation](https://docs.flutter.dev/), which offers tutorials,
samples, guidance on mobile development, and a full API reference.
