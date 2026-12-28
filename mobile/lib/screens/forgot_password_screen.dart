import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';
import '../core/theme/design_tokens.dart';
import '../shared/widgets/app_button.dart';
import '../shared/widgets/app_text_field.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final PageController _pageController = PageController();
  
  final _emailCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  String? _emailError;
  String? _otpError;
  String? _passwordError;
  String? _confirmError;

  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _isLoading = false;

  @override
  void dispose() {
    _pageController.dispose();
    _emailCtrl.dispose();
    _otpCtrl.dispose();
    _passwordCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  void _showError(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: AppColors.error,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _nextPage() {
    _pageController.nextPage(
      duration: AppDurations.normal,
      curve: AppCurves.easeOut,
    );
  }

  Future<void> _handleSendOtp() async {
    setState(() => _emailError = _emailCtrl.text.isEmpty || !_emailCtrl.text.contains('@') ? 'Valid email is required' : null);
    if (_emailError != null) return;

    setState(() => _isLoading = true);
    final auth = context.read<AuthProvider>();
    final ok = await auth.forgotPasswordOTP(_emailCtrl.text.trim());
    setState(() => _isLoading = false);

    if (!mounted) return;
    if (ok) {
      if (_pageController.hasClients && (_pageController.page ?? 0) < 0.5) {
        _nextPage();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('A new code is on its way. Codes are valid for 10 minutes.'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } else {
      _showError(auth.error ?? 'Failed to send OTP');
    }
  }

  Future<void> _handleVerifyOtp() async {
    setState(() => _otpError = _otpCtrl.text.trim().length != 6 ? 'Enter 6-digit OTP' : null);
    if (_otpError != null) return;

    setState(() => _isLoading = true);
    final auth = context.read<AuthProvider>();
    final ok = await auth.verifyOTP(_emailCtrl.text.trim(), _otpCtrl.text.trim());
    setState(() => _isLoading = false);

    if (ok) {
      _nextPage();
    } else {
      _showError(auth.error ?? 'Invalid verification code');
    }
  }

  Future<void> _handleResetPassword() async {
    setState(() {
      _passwordError = _passwordCtrl.text.length < 9 ? 'Password needs 9+ characters' : null;
      _confirmError = _passwordCtrl.text != _confirmCtrl.text ? 'Passwords do not match' : null;
    });

    if (_passwordError != null || _confirmError != null) return;

    setState(() => _isLoading = true);
    final auth = context.read<AuthProvider>();
    final ok = await auth.resetPassword(
      _emailCtrl.text.trim(),
      _otpCtrl.text.trim(),
      _passwordCtrl.text.trim(),
    );
    if (!mounted) return;
    setState(() => _isLoading = false);

    if (ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Password reset successful! Please log in.')),
      );
      Navigator.of(context).pop();
    } else {
      _showError(auth.error ?? 'Failed to reset password');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgDark,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: AppColors.textPrimary),
          onPressed: () {
            if (_pageController.page == 0) {
              Navigator.of(context).pop();
            } else {
              _pageController.previousPage(
                duration: AppDurations.normal,
                curve: AppCurves.easeOut,
              );
            }
          },
        ),
      ),
      body: SafeArea(
        child: PageView(
          controller: _pageController,
          physics: const NeverScrollableScrollPhysics(),
          children: [
            _buildEmailStep(),
            _buildOtpStep(),
            _buildPasswordStep(),
          ],
        ),
      ),
    );
  }

  Widget _buildEmailStep() {
    return _buildStepContainer(
      title: 'Forgot Password',
      subtitle: 'Enter your email address to receive an OTP.',
      child: Column(
        children: [
          AppTextField(
            controller: _emailCtrl,
            label: 'Email',
            hint: 'Enter your email',
            keyboardType: TextInputType.emailAddress,
            errorText: _emailError,
            onChanged: (_) => setState(() => _emailError = null),
          ),
          const SizedBox(height: AppSpacing.xl),
          AppButton(
            label: 'Send OTP',
            isLoading: _isLoading,
            onPressed: _handleSendOtp,
          ),
        ],
      ),
    );
  }

  Widget _buildOtpStep() {
    return _buildStepContainer(
      title: 'Enter OTP',
      subtitle:
          'Enter the 6-digit code sent to ${_emailCtrl.text}. It can take a minute; check your spam folder too.',
      child: Column(
        children: [
          if (context.watch<AuthProvider>().resetNotice != null) ...[
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.amber.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.amber.withValues(alpha: 0.5)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.info_outline, color: Colors.amber, semanticLabel: 'Note'),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(context.watch<AuthProvider>().resetNotice!),
                  ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
          ],
          AppTextField(
            controller: _otpCtrl,
            label: 'OTP',
            hint: '000000',
            keyboardType: TextInputType.number,
            errorText: _otpError,
            onChanged: (_) => setState(() => _otpError = null),
          ),
          const SizedBox(height: AppSpacing.xl),
          AppButton(
            label: 'Verify',
            onPressed: _handleVerifyOtp,
          ),
          const SizedBox(height: AppSpacing.md),
          TextButton(
            onPressed: _isLoading ? null : _handleSendOtp,
            style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
            child: const Text("Didn't get a code? Send a new one"),
          ),
        ],
      ),
    );
  }

  Widget _buildPasswordStep() {
    return _buildStepContainer(
      title: 'New Password',
      subtitle: 'Create a strong password with at least 9 characters.',
      child: Column(
        children: [
          AppTextField(
            controller: _passwordCtrl,
            label: 'New Password',
            hint: 'Enter new password',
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
            hint: 'Repeat new password',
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
          const SizedBox(height: AppSpacing.xl),
          AppButton(
            label: 'Reset Password',
            isLoading: _isLoading,
            onPressed: _handleResetPassword,
          ),
        ],
      ),
    );
  }

  Widget _buildStepContainer({required String title, required String subtitle, required Widget child}) {
    final theme = Theme.of(context);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(title, style: theme.textTheme.displayMedium),
              const SizedBox(height: AppSpacing.xs),
              Text(subtitle, style: theme.textTheme.bodyMedium),
              const SizedBox(height: AppSpacing.xxl),
              child,
            ],
          ),
        ),
      ),
    );
  }
}
