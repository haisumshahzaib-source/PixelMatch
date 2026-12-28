// ============================================================
// PixelMatch — Complaint Submission & History Screen (FR-15)
// Allows Clients and Photographers to file dispute tickets
// against a booking or user, and view their complaint history.
// Requirement: SRS FR-15, SDD Section 4.4 Complaint Module
// ============================================================

import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import '../core/network/api_client.dart';

// ─── Design Tokens (Consistent with platform dark aesthetic) ──────────────────
class _C {
  static const bg       = Color(0xFF0D0D11);
  static const card     = Color(0xFF16161E);
  static const border   = Color(0xFF262636);
  static const primary  = Color(0xFF7C3AED);
  static const text     = Color(0xFFF3F4F6);
  static const sub      = Color(0xFF9CA3AF);
  static const error    = Color(0xFFEF4444);
  static const warning  = Color(0xFFF59E0B);
  static const success  = Color(0xFF22C55E);
}

class ComplaintScreen extends StatefulWidget {
  /// Optional: pre-fill a booking ID (e.g., navigated from booking details)
  final String? bookingId;
  const ComplaintScreen({super.key, this.bookingId});

  @override
  State<ComplaintScreen> createState() => _ComplaintScreenState();
}

class _ComplaintScreenState extends State<ComplaintScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _C.bg,
      appBar: AppBar(
        backgroundColor: _C.card,
        elevation: 0,
        centerTitle: false,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 18, color: _C.text),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          'Complaints & Disputes',
          style: GoogleFonts.outfit(
            color: _C.text,
            fontWeight: FontWeight.bold,
            fontSize: 18,
          ),
        ),
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: _C.primary,
          labelColor: _C.primary,
          unselectedLabelColor: _C.sub,
          labelStyle: GoogleFonts.outfit(fontWeight: FontWeight.w600, fontSize: 13),
          tabs: const [
            Tab(text: 'Submit Complaint'),
            Tab(text: 'My Complaints'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          _SubmitComplaintTab(prefillBookingId: widget.bookingId),
          const _ComplaintHistoryTab(),
        ],
      ),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB 1: Submit Complaint Form
// ─────────────────────────────────────────────────────────────────────────────

class _SubmitComplaintTab extends StatefulWidget {
  final String? prefillBookingId;
  const _SubmitComplaintTab({this.prefillBookingId});

  @override
  State<_SubmitComplaintTab> createState() => _SubmitComplaintTabState();
}

class _SubmitComplaintTabState extends State<_SubmitComplaintTab> {
  final _formKey = GlobalKey<FormState>();
  final _subjectCtrl     = TextEditingController();
  final _descriptionCtrl = TextEditingController();
  final _bookingIdCtrl   = TextEditingController();

  String _selectedCategory = 'SERVICE_QUALITY';
  bool _isSubmitting = false;

  static const _categories = [
    ('SERVICE_QUALITY', 'Service Quality', Icons.star_outline),
    ('PAYMENT_DISPUTE', 'Payment Dispute', Icons.account_balance_wallet_outlined),
    ('MISCONDUCT',      'Misconduct',       Icons.report_outlined),
    ('NO_SHOW',         'No-Show',          Icons.event_busy_outlined),
    ('FRAUD',           'Fraud',            Icons.security_outlined),
    ('OTHER',           'Other',            Icons.help_outline),
  ];

  @override
  void initState() {
    super.initState();
    if (widget.prefillBookingId != null) {
      _bookingIdCtrl.text = widget.prefillBookingId!;
    }
  }

  @override
  void dispose() {
    _subjectCtrl.dispose();
    _descriptionCtrl.dispose();
    _bookingIdCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSubmitting = true);
    try {
      final bookingVal = _bookingIdCtrl.text.trim();
      final payload = <String, dynamic>{
        'subject'     : _subjectCtrl.text.trim(),
        'description' : _descriptionCtrl.text.trim(),
        'category'    : _selectedCategory,
        if (bookingVal.isNotEmpty) ...{
          'booking'          : bookingVal,
          'bookingReference' : bookingVal,
        },
      };

      final res  = await ApiClient.post('/complaints', payload);
      final body = jsonDecode(res.body) as Map<String, dynamic>;

      if (!mounted) return;
      if (res.statusCode == 201 && body['success'] == true) {
        _subjectCtrl.clear();
        _descriptionCtrl.clear();
        if (widget.prefillBookingId == null) _bookingIdCtrl.clear();
        setState(() => _selectedCategory = 'SERVICE_QUALITY');

        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Complaint submitted successfully. Ticket #${body['data']?['_id']?.toString().substring(0, 8) ?? '—'} created.',
            ),
            backgroundColor: _C.success,
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
        );
      } else {
        _showError(body['message'] as String? ?? 'Submission failed');
      }
    } catch (e) {
      if (mounted) _showError('Network error: $e');
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  void _showError(String msg) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: _C.error,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── Info banner ────────────────────────────────────────
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: _C.warning.withAlpha(26),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: _C.warning.withAlpha(77)),
              ),
              child: Row(
                children: [
                  Icon(Icons.info_outline_rounded, color: _C.warning, size: 18),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Complaints are reviewed by our admin team within 48 hours. Provide as much detail as possible.',
                      style: GoogleFonts.outfit(color: _C.warning, fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),

            // ── Category picker ────────────────────────────────────
            _label('Complaint Category'),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _categories.map((cat) {
                final (value, label, icon) = cat;
                final isSelected = _selectedCategory == value;
                return GestureDetector(
                  onTap: () => setState(() => _selectedCategory = value),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(
                      color: isSelected ? _C.primary.withAlpha(38) : _C.card,
                      borderRadius: BorderRadius.circular(30),
                      border: Border.all(
                        color: isSelected ? _C.primary : _C.border,
                        width: isSelected ? 1.5 : 1,
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(icon, size: 14, color: isSelected ? _C.primary : _C.sub),
                        const SizedBox(width: 6),
                        Text(
                          label,
                          style: GoogleFonts.outfit(
                            color: isSelected ? _C.primary : _C.sub,
                            fontSize: 12,
                            fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              }).toList(),
            ),
            const SizedBox(height: 24),

            // ── Booking ID (optional) ──────────────────────────────
            _label('Booking ID (Optional)'),
            const SizedBox(height: 8),
            _formField(
              controller: _bookingIdCtrl,
              hint: 'e.g. 64f8a2b3c1234567890abcde or booking #',
              icon: Icons.receipt_long_outlined,
              validator: null,
            ),
            const SizedBox(height: 20),

            // ── Subject ────────────────────────────────────────────
            _label('Subject'),
            const SizedBox(height: 8),
            _formField(
              controller: _subjectCtrl,
              hint: 'Brief summary of your complaint',
              icon: Icons.subject_rounded,
              validator: (v) => (v == null || v.trim().isEmpty) ? 'Subject is required' : null,
            ),
            const SizedBox(height: 20),

            // ── Description ────────────────────────────────────────
            _label('Detailed Description'),
            const SizedBox(height: 8),
            TextFormField(
              controller: _descriptionCtrl,
              maxLines: 6,
              minLines: 4,
              style: GoogleFonts.outfit(color: _C.text, fontSize: 14),
              decoration: InputDecoration(
                hintText: 'Describe your issue in detail. Include dates, amounts, and any relevant information…',
                hintStyle: GoogleFonts.outfit(color: _C.sub, fontSize: 13),
                filled: true,
                fillColor: _C.card,
                contentPadding: const EdgeInsets.all(16),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: _C.border),
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: _C.border),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: _C.primary, width: 1.5),
                ),
                errorBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: _C.error),
                ),
              ),
              validator: (v) {
                if (v == null || v.trim().isEmpty) return 'Description is required';
                if (v.trim().length < 20) return 'Please provide at least 20 characters';
                return null;
              },
            ),
            const SizedBox(height: 32),

            // ── Submit button ──────────────────────────────────────
            SizedBox(
              width: double.infinity,
              height: 52,
              child: ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: _C.primary,
                  foregroundColor: Colors.white,
                  elevation: 0,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                ),
                onPressed: _isSubmitting ? null : _submit,
                icon: _isSubmitting
                    ? const SizedBox(
                        width: 18, height: 18,
                        child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                      )
                    : const Icon(Icons.send_rounded, size: 18),
                label: Text(
                  _isSubmitting ? 'Submitting…' : 'Submit Complaint',
                  style: GoogleFonts.outfit(fontWeight: FontWeight.bold, fontSize: 15),
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }

  Widget _label(String text) {
    return Text(
      text,
      style: GoogleFonts.outfit(
        color: _C.text,
        fontSize: 13,
        fontWeight: FontWeight.w600,
        letterSpacing: 0.3,
      ),
    );
  }

  Widget _formField({
    required TextEditingController controller,
    required String hint,
    required IconData icon,
    String? Function(String?)? validator,
  }) {
    return TextFormField(
      controller: controller,
      style: GoogleFonts.outfit(color: _C.text, fontSize: 14),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: GoogleFonts.outfit(color: _C.sub, fontSize: 13),
        prefixIcon: Icon(icon, color: _C.sub, size: 18),
        filled: true,
        fillColor: _C.card,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: _C.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: _C.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: _C.primary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: _C.error),
        ),
      ),
      validator: validator,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB 2: My Complaint History
// ─────────────────────────────────────────────────────────────────────────────

class _ComplaintHistoryTab extends StatefulWidget {
  const _ComplaintHistoryTab();

  @override
  State<_ComplaintHistoryTab> createState() => _ComplaintHistoryTabState();
}

class _ComplaintHistoryTabState extends State<_ComplaintHistoryTab> {
  List<dynamic> _complaints = [];
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchComplaints();
  }

  Future<void> _fetchComplaints() async {
    setState(() { _isLoading = true; _error = null; });
    try {
      final res  = await ApiClient.get('/complaints/user');
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 200 && body['success'] == true) {
        setState(() {
          _complaints = (body['data'] as List<dynamic>?) ?? [];
          _isLoading  = false;
        });
      } else {
        setState(() {
          _error     = body['message'] as String? ?? 'Failed to load complaints';
          _isLoading = false;
        });
      }
    } catch (e) {
      setState(() { _error = 'Network error: $e'; _isLoading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Center(child: CircularProgressIndicator(color: _C.primary));
    }
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.wifi_off_rounded, color: _C.sub, size: 48),
            const SizedBox(height: 12),
            Text(_error!, style: GoogleFonts.outfit(color: _C.sub)),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: _fetchComplaints,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Retry'),
              style: ElevatedButton.styleFrom(backgroundColor: _C.primary, foregroundColor: Colors.white),
            ),
          ],
        ),
      );
    }
    if (_complaints.isEmpty) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.shield_outlined, color: _C.sub.withAlpha(102), size: 64),
            const SizedBox(height: 16),
            Text(
              'No Complaints Filed',
              style: GoogleFonts.outfit(color: _C.text, fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            Text(
              'All good! You have not submitted any complaint tickets.',
              textAlign: TextAlign.center,
              style: GoogleFonts.outfit(color: _C.sub, fontSize: 13),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      color: _C.primary,
      backgroundColor: _C.card,
      onRefresh: _fetchComplaints,
      child: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: _complaints.length,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (context, i) => _ComplaintCard(complaint: _complaints[i] as Map<String, dynamic>),
      ),
    );
  }
}

// ─── Complaint Card ────────────────────────────────────────────────────────────

class _ComplaintCard extends StatelessWidget {
  final Map<String, dynamic> complaint;
  const _ComplaintCard({required this.complaint});

  static Color _statusColor(String status) {
    switch (status.toLowerCase()) {
      case 'open':         return const Color(0xFFF59E0B);
      case 'under_review': return const Color(0xFF3B7EF6);
      case 'resolved':     return const Color(0xFF22C55E);
      case 'dismissed':    return const Color(0xFFEF4444);
      default:             return _C.sub;
    }
  }

  static String _statusLabel(String status) {
    switch (status.toUpperCase()) {
      case 'OPEN':         return 'Open';
      case 'UNDER_REVIEW': return 'Under Review';
      case 'RESOLVED':     return 'Resolved';
      case 'DISMISSED':    return 'Dismissed';
      default:             return status;
    }
  }

  static IconData _categoryIcon(String cat) {
    switch (cat.toUpperCase()) {
      case 'PAYMENT_DISPUTE': return Icons.account_balance_wallet_outlined;
      case 'MISCONDUCT':      return Icons.report_outlined;
      case 'NO_SHOW':         return Icons.event_busy_outlined;
      case 'FRAUD':           return Icons.security_outlined;
      default:                return Icons.star_outline;
    }
  }

  @override
  Widget build(BuildContext context) {
    final status   = complaint['status'] as String? ?? 'OPEN';
    final subject  = complaint['subject'] as String? ?? complaint['reason'] as String? ?? '—';
    final category = complaint['category'] as String? ?? 'SERVICE_QUALITY';
    final desc     = complaint['description'] as String? ?? '';
    final rawDate  = complaint['createdAt'] as String?;
    final ticketId = (complaint['_id'] as String? ?? '').substring(0, 8);

    String dateStr = '—';
    if (rawDate != null) {
      try {
        dateStr = DateFormat('dd MMM yyyy').format(DateTime.parse(rawDate));
      } catch (_) {}
    }

    final statusColor = _statusColor(status);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _C.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: _C.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header row
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: _C.primary.withAlpha(26),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(_categoryIcon(category), color: _C.primary, size: 16),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      subject,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.outfit(
                        color: _C.text,
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Ticket #$ticketId · $dateStr',
                      style: GoogleFonts.outfit(color: _C.sub, fontSize: 11),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: statusColor.withAlpha(38),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: statusColor.withAlpha(77)),
                ),
                child: Text(
                  _statusLabel(status),
                  style: GoogleFonts.outfit(
                    color: statusColor,
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
          if (desc.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Divider(color: _C.border, height: 1),
            const SizedBox(height: 12),
            Text(
              desc,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: GoogleFonts.outfit(color: _C.sub, fontSize: 13, height: 1.5),
            ),
          ],
        ],
      ),
    );
  }
}
