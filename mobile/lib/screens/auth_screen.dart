import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import '../screens/main_navigation_screen.dart';
import '../core/theme/design_tokens.dart';
import '../core/responsive/responsive_layout.dart';
import '../shared/widgets/app_button.dart';
import '../shared/widgets/app_text_field.dart';
import '../shared/widgets/brand_visual.dart';
import 'forgot_password_screen.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> with SingleTickerProviderStateMixin {
  bool _isSignUp = false;
  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _agreeTerms = false;
  String _selectedRole = 'client';

  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _fullNameCtrl = TextEditingController();
  final _usernameCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  String? _emailError;
  String? _passwordError;
  String? _confirmError;
  String? _fullNameError;

  /// One-tap demo accounts offered by a development server (empty otherwise).
  List<Map<String, dynamic>> _demoAccounts = const [];

  late final AnimationController _fadeCtrl;
  late final Animation<double> _fade;

  @override
  void initState() {
    super.initState();
    _fadeCtrl = AnimationController(
      vsync: this,
      duration: AppDurations.slow,
    )..forward();
    _fade = CurvedAnimation(parent: _fadeCtrl, curve: AppCurves.easeOut);

    AuthProvider.fetchDemoAccounts().then((accounts) {
      if (mounted) setState(() => _demoAccounts = accounts);
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final auth = context.read<AuthProvider>();
      if (auth.isAuthenticated) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
        );
      }
    });
  }

  @override
  void dispose() {
    _fadeCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _fullNameCtrl.dispose();
    _usernameCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  void _toggle() {
    _fadeCtrl.reset();
    setState(() {
      _isSignUp = !_isSignUp;
      _emailError = null;
      _passwordError = null;
      _fullNameError = null;
      _confirmError = null;
    });
    _fadeCtrl.forward();
  }

  void _validateLogin() {
    setState(() {
      _emailError = _emailCtrl.text.isEmpty ? 'Email is required' : null;
      _passwordError = _passwordCtrl.text.isEmpty ? 'Password is required' : null;
    });
  }

  void _validateSignUp() {
    setState(() {
      _fullNameError = _fullNameCtrl.text.isEmpty ? 'Full Name is required' : null;
      _emailError = _emailCtrl.text.isEmpty || !_emailCtrl.text.contains('@') ? 'Valid email is required' : null;
      _passwordError = _passwordCtrl.text.length < 9 ? 'Password needs 9+ characters' : null;
      _confirmError = _passwordCtrl.text != _confirmCtrl.text ? 'Passwords do not match' : null;
    });
  }

  void _handleLogin() async {
    _validateLogin();
    if (_emailError != null || _passwordError != null) return;

    final auth = context.read<AuthProvider>();
    final ok = await auth.login(
      _emailCtrl.text.trim(),
      _passwordCtrl.text.trim(),
    );
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
      );
    } else {
      _showError(auth.error ?? 'Login failed');
    }
  }

  void _handleDemoLogin(String role) async {
    final auth = context.read<AuthProvider>();
    final ok = await auth.loginAsDemo(role);
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
      );
    } else {
      _showError(auth.error ?? 'Demo login failed');
    }
  }

  /// Development only: one-tap sign-in to the shared demo accounts. Hidden
  /// unless the server offers it (never in production).
  Widget _buildDemoLogin(AuthProvider auth) {
    final theme = Theme.of(context);
    Map<String, dynamic>? byRole(String r) =>
        _demoAccounts.where((a) => a['role'] == r).firstOrNull;
    final options = [
      if (byRole('photographer') != null)
        (role: 'photographer', title: 'Photographer', icon: Icons.photo_camera_outlined, name: byRole('photographer')!['name']),
      if (byRole('freelancer') != null)
        (role: 'freelancer', title: 'Freelancer', icon: Icons.groups_outlined, name: byRole('freelancer')!['name']),
      if (byRole('client') != null)
        (role: 'client', title: 'Client', icon: Icons.person_outline_rounded, name: byRole('client')!['name']),
    ];
    if (options.isEmpty) return const SizedBox.shrink();
    final busy = auth.demoLoadingRole != null;

    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: AppColors.warning.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(AppRadii.lg),
        border: Border.all(color: AppColors.warning.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(children: [
            const Icon(Icons.developer_mode_rounded, size: 18, color: AppColors.warning),
            const SizedBox(width: AppSpacing.xs),
            Expanded(
              child: Text('Quick demo login',
                  style: theme.textTheme.titleSmall?.copyWith(color: AppColors.textPrimary, fontWeight: FontWeight.w700)),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: AppColors.warning.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(AppRadii.sm),
              ),
              child: const Text('DEV ONLY',
                  style: TextStyle(color: AppColors.warning, fontSize: 10.5, fontWeight: FontWeight.w800, letterSpacing: 0.6)),
            ),
          ]),
          const SizedBox(height: 4),
          Text('Signs you straight in to a shared test account. Not shown on live servers.',
              style: theme.textTheme.bodySmall?.copyWith(color: AppColors.textMuted)),
          const SizedBox(height: AppSpacing.sm),
          Row(children: [
            for (final o in options) ...[
              Expanded(
                child: Semantics(
                  button: true,
                  label: 'Log in as the demo ${o.title.toLowerCase()}',
                  child: OutlinedButton(
                    onPressed: busy ? null : () => _handleDemoLogin(o.role),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppColors.textPrimary,
                      side: const BorderSide(color: AppColors.border),
                      minimumSize: const Size.fromHeight(72),
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadii.md)),
                    ),
                    child: auth.demoLoadingRole == o.role
                        ? const SizedBox(
                            width: 20, height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.brandBlue))
                        // Icon above the text, so up to three buttons fit side by side on a phone.
                        : Column(mainAxisSize: MainAxisSize.min, children: [
                            Icon(o.icon, size: 20, color: AppColors.brandBlue),
                            const SizedBox(height: 4),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(o.title,
                                  maxLines: 1,
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                            ),
                            Text('${o.name ?? ''}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: AppColors.textMuted, fontSize: 11.5)),
                          ]),
                  ),
                ),
              ),
              if (o != options.last) const SizedBox(width: AppSpacing.sm),
            ],
          ]),
        ],
      ),
    );
  }

  void _handleSignUp() async {
    _validateSignUp();
    if (_fullNameError != null || _emailError != null || _passwordError != null || _confirmError != null) return;

    if (!_agreeTerms) {
      _showError('Please accept Terms & Conditions');
      return;
    }

    final auth = context.read<AuthProvider>();
    final email = _emailCtrl.text.trim();

    // Step 1: Request OTP from backend
    final otpSent = await auth.sendOTP(email);
    if (!mounted) return;
    if (!otpSent) {
      _showError(auth.error ?? 'Failed to send OTP');
      return;
    }

    // Step 2: Show OTP verification dialog
    final enteredOtp = await _showOtpDialog(email);
    if (!mounted || enteredOtp == null) return;

    // Step 3: Complete registration with OTP
    final ok = await auth.signUp(
      fullName: _fullNameCtrl.text.trim(),
      email: email,
      username: _usernameCtrl.text.trim(),
      password: _passwordCtrl.text.trim(),
      role: _selectedRole,
      otp: enteredOtp,
    );
    if (!mounted) return;
    if (ok) {
      // Backend auto-logs in on successful registration (returns token)
      if (auth.isAuthenticated) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
        );
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Account created! Please log in.')),
        );
        _toggle();
      }
    } else {
      _showError(auth.error ?? 'Sign up failed');
    }
  }

  /// Shows a modal dialog asking for the 6-digit OTP sent to [email].
  /// Returns the entered code, or null if the user cancelled.
  Future<String?> _showOtpDialog(String email) async {
    final auth = context.read<AuthProvider>();
    final otpCtrl = TextEditingController(text: auth.lastDevOtp ?? '');
    String? otpError;

    return showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            return AlertDialog(
              backgroundColor: AppColors.surface1,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              title: Row(
                children: const [
                  Icon(Icons.mark_email_read_outlined, color: AppColors.brandBlue, size: 22),
                  SizedBox(width: 8),
                  Text('Verify Email', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                ],
              ),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'A 6-digit code has been sent to\n$email\n\n(Please check your Inbox and Spam/Junk folder)',
                    style: const TextStyle(color: AppColors.textMuted, fontSize: 13),
                  ),
                  if (auth.lastDevOtp != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppColors.brandBlue.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: AppColors.brandBlue.withValues(alpha: 0.3)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.developer_mode, size: 14, color: AppColors.brandBlue),
                          const SizedBox(width: 6),
                          Text(
                            'Dev Code: ${auth.lastDevOtp}',
                            style: const TextStyle(color: AppColors.brandBlue, fontSize: 12, fontWeight: FontWeight.bold),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 20),
                  TextField(
                    controller: otpCtrl,
                    autofocus: true,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 24,
                      fontWeight: FontWeight.bold,
                      letterSpacing: 12,
                    ),
                    decoration: InputDecoration(
                      counterText: '',
                      hintText: '••••••',
                      hintStyle: TextStyle(color: AppColors.textMuted, letterSpacing: 8),
                      errorText: otpError,
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: AppColors.brandBlue, width: 2),
                      ),
                      errorBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: AppColors.error),
                      ),
                      focusedErrorBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: AppColors.error, width: 2),
                      ),
                    ),
                    onChanged: (_) => setDialogState(() => otpError = null),
                  ),
                ],
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(null),
                  child: const Text('Cancel', style: TextStyle(color: AppColors.textMuted)),
                ),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.brandBlue,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: () {
                    final code = otpCtrl.text.trim();
                    if (code.length != 6) {
                      setDialogState(() => otpError = 'Enter the 6-digit code');
                      return;
                    }
                    Navigator.of(ctx).pop(code);
                  },
                  child: const Text('Verify & Register'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  void _handleGoogleOAuth() async {
    final auth = context.read<AuthProvider>();
    final ok = await auth.loginWithGoogle();
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const MainNavigationScreen()),
      );
    } else {
      final err = auth.error ?? 'Google sign in failed';
      if (!err.toLowerCase().contains('canceled') && !err.toLowerCase().contains('networkerror')) {
        _showError(err);
      }
    }
  }

  void _showError(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: AppColors.error,
        behavior: SnackBarBehavior.floating,
        margin: const EdgeInsets.all(AppSpacing.md),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    final formContent = FadeTransition(
      opacity: _fade,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.xxxl),
            child: _isSignUp
                ? _buildSignUpForm(auth)
                : _buildLoginForm(auth),
          ),
        ),
      ),
    );

    return Scaffold(
      backgroundColor: AppColors.bgDark,
      body: SafeArea(
        child: ResponsiveLayout(
          compact: formContent,
          expanded: Row(
            children: [
              const Expanded(
                flex: 1,
                child: BrandVisual(),
              ),
              Expanded(
                flex: 1,
                child: formContent,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLoginForm(AuthProvider auth) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (ResponsiveLayout.isCompact(context)) ...[
          _Logo(),
          const SizedBox(height: AppSpacing.xl),
        ],
        Text(
          'Welcome Back',
          style: theme.textTheme.displayMedium,
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          'Log in to your account',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: AppSpacing.xl),
        AppTextField(
          controller: _emailCtrl,
          label: 'Email',
          hint: 'Enter your email',
          keyboardType: TextInputType.emailAddress,
          errorText: _emailError,
          onChanged: (_) => setState(() => _emailError = null),
        ),
        const SizedBox(height: AppSpacing.md),
        AppTextField(
          controller: _passwordCtrl,
          label: 'Password',
          hint: 'Enter your password',
          obscureText: _obscurePassword,
          errorText: _passwordError,
          onChanged: (_) => setState(() => _passwordError = null),
          suffixIcon: IconButton(
            icon: Icon(
              _obscurePassword ? Icons.visibility_off_outlined : Icons.visibility_outlined,
              color: AppColors.textMuted,
            ),
            onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const ForgotPasswordScreen()),
              );
            },
            style: TextButton.styleFrom(
              foregroundColor: AppColors.brandBlue,
              textStyle: theme.textTheme.labelLarge,
            ),
            child: const Text('Forgot Password?'),
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        AppButton(
          label: 'Log In',
          isLoading: auth.isLoading,
          onPressed: _handleLogin,
        ),
        const SizedBox(height: AppSpacing.xl),
        _buildDivider(),
        const SizedBox(height: AppSpacing.xl),
        _buildSocialButton(
          label: 'Continue with Google',
          isLoading: auth.isGoogleLoading,
          onPressed: _handleGoogleOAuth,
          icon: _GoogleIcon(),
        ),
        if (_demoAccounts.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.lg),
          _buildDemoLogin(auth),
        ],

        const SizedBox(height: AppSpacing.xl),
        _buildToggleText(),
      ],
    );
  }

  Widget _buildSignUpForm(AuthProvider auth) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (ResponsiveLayout.isCompact(context)) ...[
          _Logo(),
          const SizedBox(height: AppSpacing.xl),
        ],
        Text(
          'Create Account',
          style: theme.textTheme.displayMedium,
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          'Join PixelMatch today',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: AppSpacing.xl),
        AppTextField(
          controller: _fullNameCtrl,
          label: 'Full Name',
          hint: 'Enter your full name',
          errorText: _fullNameError,
          onChanged: (_) => setState(() => _fullNameError = null),
        ),
        const SizedBox(height: AppSpacing.md),
        AppTextField(
          controller: _emailCtrl,
          label: 'Email',
          hint: 'Enter your email',
          keyboardType: TextInputType.emailAddress,
          errorText: _emailError,
          onChanged: (_) => setState(() => _emailError = null),
        ),
        const SizedBox(height: AppSpacing.md),
        AppTextField(
          controller: _usernameCtrl,
          label: 'Username',
          hint: 'Choose a username',
        ),
        const SizedBox(height: AppSpacing.md),
        AppTextField(
          controller: _passwordCtrl,
          label: 'Password',
          hint: 'Create a strong password',
          obscureText: _obscurePassword,
          errorText: _passwordError,
          onChanged: (_) => setState(() => _passwordError = null),
          suffixIcon: IconButton(
            icon: Icon(
              _obscurePassword ? Icons.visibility_off_outlined : Icons.visibility_outlined,
              color: AppColors.textMuted,
            ),
            onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        AppTextField(
          controller: _confirmCtrl,
          label: 'Confirm Password',
          hint: 'Repeat your password',
          obscureText: _obscureConfirm,
          errorText: _confirmError,
          onChanged: (_) => setState(() => _confirmError = null),
          suffixIcon: IconButton(
            icon: Icon(
              _obscureConfirm ? Icons.visibility_off_outlined : Icons.visibility_outlined,
              color: AppColors.textMuted,
            ),
            onPressed: () => setState(() => _obscureConfirm = !_obscureConfirm),
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        
        // Role picker
        Row(
          children: [
            Expanded(child: _buildRoleChip('client', 'Client')),
            const SizedBox(width: AppSpacing.md),
            Expanded(child: _buildRoleChip('photographer', 'Photographer')),
          ],
        ),
        const SizedBox(height: AppSpacing.lg),

        // Terms
        Row(
          children: [
            Checkbox(
              value: _agreeTerms,
              onChanged: (v) => setState(() => _agreeTerms = v ?? false),
              activeColor: AppColors.brandBlue,
            ),
            Expanded(
              child: Text(
                'I agree to the Terms & Conditions and Privacy Policy',
                style: theme.textTheme.bodyMedium,
              ),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xl),
        
        AppButton(
          label: 'Sign Up',
          isLoading: auth.isLoading,
          onPressed: _handleSignUp,
        ),
        const SizedBox(height: AppSpacing.xxxl),
        _buildToggleText(),
      ],
    );
  }

  Widget _buildRoleChip(String value, String label) {
    final active = _selectedRole == value;
    final theme = Theme.of(context);
    return GestureDetector(
      onTap: () => setState(() => _selectedRole = value),
      child: AnimatedContainer(
        duration: AppDurations.fast,
        height: 48,
        decoration: BoxDecoration(
          color: active ? AppColors.brandBlue.withValues(alpha: 0.15) : AppColors.surface1,
          borderRadius: BorderRadius.circular(AppRadii.md),
          border: Border.all(
            color: active ? AppColors.brandBlue : AppColors.border,
            width: active ? 2.0 : 1.0,
          ),
        ),
        alignment: Alignment.center,
        child: Text(
          label,
          style: theme.textTheme.labelLarge?.copyWith(
            color: active ? AppColors.brandBlue : AppColors.textSecondary,
          ),
        ),
      ),
    );
  }

  Widget _buildDivider() {
    return Row(
      children: [
        const Expanded(child: Divider(color: AppColors.border)),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
          child: Text(
            'or',
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: AppColors.textMuted),
          ),
        ),
        const Expanded(child: Divider(color: AppColors.border)),
      ],
    );
  }

  Widget _buildToggleText() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text(
          _isSignUp ? 'Already have an account?' : 'Don\'t have an account?',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
        TextButton(
          onPressed: _toggle,
          style: TextButton.styleFrom(
            foregroundColor: AppColors.brandBlue,
          ),
          child: Text(_isSignUp ? 'Log In' : 'Sign Up'),
        ),
      ],
    );
  }



  Widget _buildSocialButton({
    required String label,
    required bool isLoading,
    required VoidCallback onPressed,
    required Widget icon,
  }) {
    return GestureDetector(
      onTap: isLoading ? null : onPressed,
      child: AnimatedContainer(
        duration: AppDurations.fast,
        width: double.infinity,
        height: 56,
        decoration: BoxDecoration(
          color: AppColors.surface2,
          borderRadius: BorderRadius.circular(AppRadii.lg),
          border: Border.all(color: AppColors.border),
        ),
        alignment: Alignment.center,
        child: isLoading
            ? const SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.brandBlue),
              )
            : Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  icon,
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    label,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w500,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}

// ── Google Colored "G" Icon ──────────────────────────────────
class _GoogleIcon extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 22,
      height: 22,
      child: CustomPaint(painter: _GooglePainter()),
    );
  }
}

class _GooglePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = size.width / 2;
    final strokeW = size.width * 0.18;

    // Blue arc (top-right)
    _drawArc(canvas, center, radius, strokeW, 315 * 3.14159 / 180, 135 * 3.14159 / 180, const Color(0xFF4285F4));
    // Red arc (left)
    _drawArc(canvas, center, radius, strokeW, 90 * 3.14159 / 180, 90 * 3.14159 / 180, const Color(0xFFEA4335));
    // Yellow arc (bottom)
    _drawArc(canvas, center, radius, strokeW, 180 * 3.14159 / 180, 90 * 3.14159 / 180, const Color(0xFFFBBC05));
    // Green arc (right)
    _drawArc(canvas, center, radius, strokeW, 270 * 3.14159 / 180, 45 * 3.14159 / 180, const Color(0xFF34A853));

    // Horizontal bar
    final barPaint = Paint()
      ..color = const Color(0xFF4285F4)
      ..strokeWidth = strokeW
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(
      Offset(center.dx, center.dy),
      Offset(center.dx + radius - strokeW / 2, center.dy),
      barPaint,
    );
  }

  void _drawArc(Canvas canvas, Offset center, double radius, double strokeW,
      double startAngle, double sweepAngle, Color color) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = strokeW
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.butt;
    final rect = Rect.fromCircle(center: center, radius: radius - strokeW / 2);
    canvas.drawArc(rect, startAngle, sweepAngle, false, paint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _Logo extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Container(
          width: 56,
          height: 56,
          decoration: const BoxDecoration(
            shape: BoxShape.circle,
            gradient: AppColors.primaryGradient,
          ),
          child: const Icon(
            Icons.camera_enhance_rounded,
            color: Colors.white,
            size: 32,
          ),
        ),
        const SizedBox(width: AppSpacing.sm),
        const Text(
          'PixelMatch',
          style: TextStyle(
            fontSize: 32,
            fontWeight: FontWeight.bold,
            color: Colors.white,
            letterSpacing: -0.5,
          ),
        ),
      ],
    );
  }
}
