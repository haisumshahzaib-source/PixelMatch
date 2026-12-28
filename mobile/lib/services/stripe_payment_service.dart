// ============================================================
// PixelMatch - Card payments
//
// Two modes, chosen by the backend (PAYMENTS_MODE):
//   live / test  Real Stripe. Card details are entered in Stripe's own
//                Payment Sheet and go straight to Stripe; the app never sees
//                them.
//   demo         No Stripe account needed. A Stripe-style card form; only
//                Stripe's test card numbers are accepted, and the server
//                decides the outcome. No real money moves.
//
// In both modes the app shows "Payment successful" only after the server
// confirms the payment. It never assumes success.
// ============================================================

import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import 'package:google_fonts/google_fonts.dart';
import '../core/network/api_client.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/display_format.dart';

class PaymentSession {
  final String paymentId;
  final String clientSecret;
  final String mode; // live | test | demo
  final String publishableKey;
  final num amount;
  final String currency;

  PaymentSession.fromJson(Map<String, dynamic> j)
      : paymentId = (j['paymentId'] ?? j['orderId'] ?? '').toString(),
        clientSecret = (j['clientSecret'] ?? '').toString(),
        mode = (j['mode'] ?? 'test').toString(),
        publishableKey = (j['publishableKey'] ?? '').toString(),
        amount = (j['amount'] as num?) ?? 0,
        currency = (j['currency'] ?? 'pkr').toString();

  bool get isDemo => mode == 'demo';
  String get amountLabel =>
      currency.toLowerCase() == 'pkr' ? formatPkr(amount) : '${currency.toUpperCase()} ${amount.toStringAsFixed(2)}';
}

class CardDeclined implements Exception {
  final String message;
  CardDeclined(this.message);
  @override
  String toString() => message;
}

class StripePaymentService {
  static final StripePaymentService _instance = StripePaymentService._internal();
  factory StripePaymentService() => _instance;
  StripePaymentService._internal();

  static String _message(String body, String fallback) {
    try {
      final j = jsonDecode(body);
      if (j is Map && j['message'] is String) return j['message'] as String;
    } catch (_) {}
    return fallback;
  }

  /// Creates the payment on the server. By default the server charges
  /// everything still owed. Pass [installmentAmount] to pay only part of it;
  /// the server caps it at the remaining balance and enforces a minimum.
  Future<PaymentSession> createPaymentSession({required String bookingId, String? notes, double? installmentAmount}) async {
    final res = await ApiClient.post('/payments/create', {
      'bookingId': bookingId,
      // Required by validation; without `installment` the server uses the full balance.
      'amount': installmentAmount ?? 1,
      if (installmentAmount != null) 'installment': true,
      if (notes != null) 'notes': notes,
    });
    if (res.statusCode != 200 && res.statusCode != 201) {
      throw Exception(_message(res.body, 'Could not start the payment.'));
    }
    final data = (jsonDecode(res.body)['data'] as Map?)?.cast<String, dynamic>() ?? {};
    final session = PaymentSession.fromJson(data);
    if (session.paymentId.isEmpty || session.clientSecret.isEmpty) {
      throw Exception('The payment could not be started. Please try again.');
    }
    return session;
  }

  /// Demo mode: charge a test card. Throws [CardDeclined] with Stripe's message.
  Future<void> confirmDemoCard(PaymentSession session,
      {required String cardNumber, required String expMonth, required String expYear, required String cvc}) async {
    final res = await ApiClient.post('/payments/${session.paymentId}/demo-confirm', {
      'cardNumber': cardNumber,
      'expMonth': expMonth,
      'expYear': expYear,
      'cvc': cvc,
    });
    if (res.statusCode == 200) return;
    if (res.statusCode == 402) throw CardDeclined(_message(res.body, 'Your card was declined.'));
    throw Exception(_message(res.body, 'Payment failed. Please try again.'));
  }

  /// Real mode: Stripe's Payment Sheet. Returns false if the user closed it.
  Future<bool> presentStripeSheet(PaymentSession session) async {
    if (session.publishableKey.isEmpty) {
      throw Exception('Card payments are not configured on the server yet.');
    }
    Stripe.publishableKey = session.publishableKey;
    await Stripe.instance.applySettings();
    await Stripe.instance.initPaymentSheet(
      paymentSheetParameters: SetupPaymentSheetParameters(
        paymentIntentClientSecret: session.clientSecret,
        merchantDisplayName: 'PixelMatch',
        style: ThemeMode.dark,
      ),
    );
    try {
      await Stripe.instance.presentPaymentSheet();
      return true;
    } on StripeException catch (e) {
      if (e.error.code == FailureCode.Canceled) return false;
      throw CardDeclined(e.error.localizedMessage ?? e.error.message ?? 'Your card was declined.');
    }
  }

  /// Asks the server (which checks Stripe) for the confirmed status.
  Future<String> waitForConfirmation(String paymentId, {Duration timeout = const Duration(seconds: 30)}) async {
    final deadline = DateTime.now().add(timeout);
    while (DateTime.now().isBefore(deadline)) {
      try {
        final res = await ApiClient.get('/payments/status/$paymentId');
        if (res.statusCode == 200) {
          final status = ((jsonDecode(res.body)['data'] as Map?)?['status'] ?? '').toString().toLowerCase();
          if (status != 'pending' && status.isNotEmpty) return status;
        }
      } catch (_) {}
      await Future.delayed(const Duration(seconds: 2));
    }
    return 'pending';
  }

  /// Opens the checkout for a booking.
  Future<bool?> presentPaymentSheet(
    BuildContext context, {
    required String bookingId,
    double amount = 0,
    String currency = 'PKR',
    String eventTitle = 'Photography Booking',
    double? installmentAmount,
    required VoidCallback onComplete,
  }) {
    return showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _CheckoutSheet(
        bookingId: bookingId,
        eventTitle: eventTitle,
        installmentAmount: installmentAmount,
        onComplete: onComplete,
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Checkout sheet
// ─────────────────────────────────────────────────────────────────────────────
enum _Step { starting, cardForm, stripeSheet, verifying, success, pending, failed }

class _CheckoutSheet extends StatefulWidget {
  final String bookingId;
  final String eventTitle;
  final double? installmentAmount;
  final VoidCallback onComplete;
  const _CheckoutSheet({required this.bookingId, required this.eventTitle, this.installmentAmount, required this.onComplete});

  @override
  State<_CheckoutSheet> createState() => _CheckoutSheetState();
}

class _CheckoutSheetState extends State<_CheckoutSheet> {
  final _service = StripePaymentService();
  _Step _step = _Step.starting;
  PaymentSession? _session;
  String? _error;
  String? _cardError;
  bool _paying = false;

  final _number = TextEditingController();
  final _expiry = TextEditingController();
  final _cvc = TextEditingController();
  final _name = TextEditingController();

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void dispose() {
    _number.dispose();
    _expiry.dispose();
    _cvc.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    setState(() {
      _step = _Step.starting;
      _error = null;
    });
    try {
      final session = await _service.createPaymentSession(
        bookingId: widget.bookingId,
        notes: widget.installmentAmount != null
            ? 'Part payment for ${widget.eventTitle}'
            : 'Escrow payment for ${widget.eventTitle}',
        installmentAmount: widget.installmentAmount,
      );
      if (!mounted) return;
      _session = session;
      if (session.isDemo) {
        setState(() => _step = _Step.cardForm);
      } else if (kIsWeb) {
        _fail('Card payments run in the PixelMatch mobile app. Please pay from your phone.');
      } else {
        setState(() => _step = _Step.stripeSheet);
        final completed = await _service.presentStripeSheet(session);
        if (!mounted) return;
        if (!completed) {
          Navigator.pop(context, false); // closed by the user; nothing was charged
          return;
        }
        await _verify();
      }
    } on CardDeclined catch (e) {
      _fail(e.message);
    } catch (e) {
      _fail(e.toString().replaceFirst('Exception: ', ''));
    }
  }

  void _fail(String message) {
    if (!mounted) return;
    setState(() {
      _step = _Step.failed;
      _error = message;
    });
  }

  Future<void> _verify() async {
    setState(() => _step = _Step.verifying);
    final status = await _service.waitForConfirmation(_session!.paymentId);
    if (!mounted) return;
    if (status == 'held_in_escrow' || status == 'paid') {
      setState(() => _step = _Step.success);
      widget.onComplete();
    } else if (status == 'pending') {
      setState(() => _step = _Step.pending);
      widget.onComplete();
    } else {
      _fail(status == 'cancelled' ? 'The payment was cancelled.' : 'The payment did not go through.');
    }
  }

  Future<void> _payDemo() async {
    final digits = _number.text.replaceAll(RegExp(r'\D'), '');
    final exp = _expiry.text.split('/');
    final problem = _validateCard(digits, exp, _cvc.text);
    if (problem != null) {
      setState(() => _cardError = problem);
      return;
    }
    setState(() {
      _paying = true;
      _cardError = null;
    });
    try {
      await _service.confirmDemoCard(_session!, cardNumber: digits, expMonth: exp[0], expYear: exp[1], cvc: _cvc.text);
      if (!mounted) return;
      await _verify();
    } on CardDeclined catch (e) {
      if (mounted) setState(() => _cardError = e.message); // stay on the form, like Stripe
    } catch (e) {
      if (mounted) setState(() => _cardError = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _paying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      padding: const EdgeInsets.fromLTRB(24, 12, 24, 24),
      decoration: const BoxDecoration(
        color: AppColors.surface1,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2)),
                ),
              ),
              ..._body(),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _body() {
    switch (_step) {
      case _Step.starting:
      case _Step.stripeSheet:
        return [_spinner('Opening secure checkout…')];
      case _Step.verifying:
        return [_spinner('Confirming your payment…')];
      case _Step.cardForm:
        return _cardForm();
      case _Step.success:
        return _result(
          icon: Icons.check_circle,
          color: AppColors.success,
          title: 'Payment successful',
          text: '${_session?.amountLabel ?? ''} is held securely in escrow until your shoot is completed.'
              '${_session?.isDemo == true ? '\n\nDemo payment: no real money was charged.' : ''}',
          action: 'Done',
          onAction: () => Navigator.pop(context, true),
        );
      case _Step.pending:
        return _result(
          icon: Icons.schedule,
          color: AppColors.warning,
          title: 'Payment processing',
          text: 'Your bank is still confirming this payment. We will notify you as soon as it is confirmed; '
              'please do not pay again.',
          action: 'OK',
          onAction: () => Navigator.pop(context, false),
        );
      case _Step.failed:
        return _result(
          icon: Icons.error_outline,
          color: AppColors.error,
          title: 'Payment not completed',
          text: _error ?? 'Something went wrong.',
          action: 'Try again',
          onAction: _start,
          secondary: 'Close',
          onSecondary: () => Navigator.pop(context, false),
        );
    }
  }

  Widget _spinner(String text) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 40),
        child: Column(
          children: [
            const CircularProgressIndicator(color: AppColors.primaryBlue),
            const SizedBox(height: 16),
            Text(text, style: GoogleFonts.outfit(color: AppColors.textSecondary)),
          ],
        ),
      );

  List<Widget> _result({
    required IconData icon,
    required Color color,
    required String title,
    required String text,
    required String action,
    required VoidCallback onAction,
    String? secondary,
    VoidCallback? onSecondary,
  }) =>
      [
        const SizedBox(height: 8),
        Icon(icon, color: color, size: 56),
        const SizedBox(height: 12),
        Text(title, textAlign: TextAlign.center, style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.white)),
        const SizedBox(height: 8),
        Text(text, textAlign: TextAlign.center, style: GoogleFonts.outfit(color: AppColors.textSecondary, height: 1.4)),
        const SizedBox(height: 24),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: AppColors.primaryBlue,
            minimumSize: const Size.fromHeight(48),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
          onPressed: onAction,
          child: Text(action, style: GoogleFonts.outfit(fontWeight: FontWeight.bold, color: Colors.white)),
        ),
        if (secondary != null)
          TextButton(onPressed: onSecondary, child: Text(secondary, style: GoogleFonts.outfit(color: AppColors.textSecondary))),
      ];

  // ── Demo card form (Stripe-style) ──────────────────────────────────────────
  List<Widget> _cardForm() {
    final s = _session!;
    final digits = _number.text.replaceAll(RegExp(r'\D'), '');
    final brand = _brand(digits);
    return [
      Row(
        children: [
          Expanded(child: Text('Pay by card', style: GoogleFonts.outfit(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.white))),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: AppColors.warning.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: AppColors.warning.withValues(alpha: 0.6)),
            ),
            child: Text('TEST MODE', style: GoogleFonts.outfit(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.warning)),
          ),
        ],
      ),
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(12)),
        child: Row(
          children: [
            Expanded(child: Text(widget.eventTitle, style: GoogleFonts.outfit(color: AppColors.textSecondary))),
            Text(s.amountLabel, style: GoogleFonts.outfit(fontSize: 17, fontWeight: FontWeight.bold, color: Colors.white)),
          ],
        ),
      ),
      const SizedBox(height: 16),
      _label('Card information'),
      Container(
        decoration: BoxDecoration(
          color: AppColors.surface2,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: _cardError != null ? AppColors.error : AppColors.border),
        ),
        child: Column(
          children: [
            _field(
              controller: _number,
              hint: '1234 1234 1234 1234',
              keyboard: TextInputType.number,
              formatters: [_CardNumberFormatter()],
              autofill: const [AutofillHints.creditCardNumber],
              suffix: Text(brand, style: GoogleFonts.outfit(color: AppColors.textSecondary, fontSize: 12, fontWeight: FontWeight.w600)),
            ),
            const Divider(height: 1, color: AppColors.border),
            Row(
              children: [
                Expanded(
                  child: _field(
                    controller: _expiry,
                    hint: 'MM / YY',
                    keyboard: TextInputType.number,
                    formatters: [_ExpiryFormatter()],
                    autofill: const [AutofillHints.creditCardExpirationDate],
                  ),
                ),
                Container(width: 1, height: 48, color: AppColors.border),
                Expanded(
                  child: _field(
                    controller: _cvc,
                    hint: 'CVC',
                    keyboard: TextInputType.number,
                    obscure: true,
                    formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(brand == 'AMEX' ? 4 : 3)],
                    autofill: const [AutofillHints.creditCardSecurityCode],
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
      if (_cardError != null)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(_cardError!, style: GoogleFonts.outfit(color: AppColors.error, fontSize: 13)),
        ),
      const SizedBox(height: 12),
      _label('Name on card'),
      Container(
        decoration: BoxDecoration(color: AppColors.surface2, borderRadius: BorderRadius.circular(12), border: Border.all(color: AppColors.border)),
        child: _field(controller: _name, hint: 'Full name', keyboard: TextInputType.name, autofill: const [AutofillHints.creditCardName]),
      ),
      const SizedBox(height: 20),
      ElevatedButton(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.primaryBlue,
          disabledBackgroundColor: AppColors.primaryBlue.withValues(alpha: 0.5),
          minimumSize: const Size.fromHeight(50),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
        onPressed: _paying ? null : _payDemo,
        child: _paying
            ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
            : Text('Pay ${s.amountLabel}', style: GoogleFonts.outfit(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
      ),
      const SizedBox(height: 12),
      Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.lock_outline, size: 14, color: AppColors.textMuted),
          const SizedBox(width: 4),
          Text('Held in escrow until your shoot is completed', style: GoogleFonts.outfit(fontSize: 12, color: AppColors.textMuted)),
        ],
      ),
      const SizedBox(height: 16),
      Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: Text('Test cards (no real money is charged)', style: GoogleFonts.outfit(fontSize: 13, color: AppColors.textSecondary)),
          children: [
            for (final c in const [
              ['4242 4242 4242 4242', 'Succeeds'],
              ['4000 0000 0000 9995', 'Declined: insufficient funds'],
              ['4000 0000 0000 0002', 'Declined: generic'],
            ])
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: Text(c[0], style: GoogleFonts.robotoMono(color: Colors.white, fontSize: 13)),
                subtitle: Text('${c[1]} · any future date, any CVC', style: GoogleFonts.outfit(color: AppColors.textMuted, fontSize: 12)),
                trailing: TextButton(
                  onPressed: () => setState(() {
                    _number.text = c[0];
                    _cardError = null;
                  }),
                  child: const Text('Use'),
                ),
              ),
          ],
        ),
      ),
    ];
  }

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Text(text, style: GoogleFonts.outfit(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.textSecondary)),
      );

  Widget _field({
    required TextEditingController controller,
    required String hint,
    required TextInputType keyboard,
    List<TextInputFormatter> formatters = const [],
    Iterable<String>? autofill,
    bool obscure = false,
    Widget? suffix,
  }) =>
      TextField(
        controller: controller,
        keyboardType: keyboard,
        inputFormatters: formatters,
        autofillHints: autofill,
        obscureText: obscure,
        onChanged: (_) => setState(() => _cardError = null),
        style: GoogleFonts.outfit(color: Colors.white, fontSize: 15),
        decoration: InputDecoration(
          hintText: hint,
          hintStyle: GoogleFonts.outfit(color: AppColors.textMuted),
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          suffixIcon: suffix == null ? null : Padding(padding: const EdgeInsets.only(right: 12), child: Center(widthFactor: 1, child: suffix)),
        ),
      );
}

// ── Card helpers ─────────────────────────────────────────────────────────────
String _brand(String digits) {
  if (digits.startsWith('4')) return 'VISA';
  if (RegExp(r'^(5[1-5]|2[2-7])').hasMatch(digits)) return 'MASTERCARD';
  if (RegExp(r'^3[47]').hasMatch(digits)) return 'AMEX';
  return '';
}

bool _luhn(String digits) {
  var sum = 0;
  for (var i = 0; i < digits.length; i++) {
    var d = int.parse(digits[digits.length - 1 - i]);
    if (i.isOdd) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return digits.length >= 12 && sum % 10 == 0;
}

String? _validateCard(String digits, List<String> exp, String cvc) {
  if (!_luhn(digits)) return 'Your card number is invalid.';
  if (exp.length != 2) return "Your card's expiration date is incomplete.";
  final month = int.tryParse(exp[0].trim()) ?? 0;
  final year = 2000 + (int.tryParse(exp[1].trim()) ?? 0);
  if (month < 1 || month > 12) return "Your card's expiration date is invalid.";
  if (!DateTime(year, month + 1).isAfter(DateTime.now())) return "Your card's expiration date is in the past.";
  final cvcLength = _brand(digits) == 'AMEX' ? 4 : 3;
  if (cvc.length != cvcLength) return "Your card's security code is incomplete.";
  return null;
}

class _CardNumberFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    final amex = RegExp(r'^3[47]').hasMatch(digits);
    digits = digits.substring(0, digits.length.clamp(0, amex ? 15 : 16));
    final groups = amex ? [4, 6, 5] : [4, 4, 4, 4];
    final out = StringBuffer();
    var i = 0;
    for (final g in groups) {
      if (i >= digits.length) break;
      if (out.isNotEmpty) out.write(' ');
      out.write(digits.substring(i, (i + g).clamp(0, digits.length)));
      i += g;
    }
    final text = out.toString();
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}

class _ExpiryFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    var digits = newValue.text.replaceAll(RegExp(r'\D'), '');
    if (digits.length > 4) digits = digits.substring(0, 4);
    final deleting = newValue.text.length < oldValue.text.length;
    final text = digits.length > 2 || (digits.length == 2 && !deleting)
        ? '${digits.substring(0, 2)} / ${digits.substring(2)}'
        : digits;
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }
}
