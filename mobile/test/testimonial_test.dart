import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Testimonial Data Structure & Formatting Tests (FR-12)', () {
    test('Extracts client full name or fallback name correctly', () {
      final item1 = {
        'client': {'firstName': 'Ayesha', 'lastName': 'Raza', 'fullName': 'Ayesha Raza'},
        'content': 'Great photographer!',
        'rating': 5,
      };

      final clientMap = item1['client'] as Map<String, dynamic>;
      final author = clientMap['fullName'] ?? "${clientMap['firstName']} ${clientMap['lastName']}";
      expect(author, 'Ayesha Raza');
    });

    test('Parses rating correctly and defaults to 5.0', () {
      final item1 = {'rating': 4.5};
      final item2 = <String, dynamic>{};

      final r1 = (item1['rating'] as num?)?.toDouble() ?? 5.0;
      final r2 = (item2['rating'] as num?)?.toDouble() ?? 5.0;

      expect(r1, 4.5);
      expect(r2, 5.0);
    });

    test('Sanitizes SVG avatar URL to PNG avatar URL', () {
      const rawAvatar = 'https://api.dicebear.com/7.x/initials/svg?seed=Ayesha%20Raza';
      final avatarUrl = rawAvatar.replaceAll('/svg?', '/png?');

      expect(avatarUrl, 'https://api.dicebear.com/7.x/initials/png?seed=Ayesha%20Raza');
    });
  });
}
