import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:pixelmatch_mobile/core/network/api_client.dart';
import 'package:pixelmatch_mobile/providers/auth_provider.dart';
void main(){
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('Android client login and booking', (tester) async {
    expect(ApiClient.baseUrl,'http://127.0.0.1:5000/api/v1');
    final auth=AuthProvider();
    await tester.pumpAndSettle();
    expect(await auth.login('client@example.com','Only-test-938!'),isTrue,reason:auth.error);
    expect(await ApiClient.getToken(),isNotEmpty);
    final res=await ApiClient.post('/bookings',{
      'photographerId':'77acbeff134db296744da001',
      'eventDate':DateTime.now().toUtc().add(const Duration(days:12)).toIso8601String(),
      'startTime':'10:00','eventType':'Wedding Test','location':'Lahore','duration':2,
    });
    expect(res.statusCode,201,reason:jsonDecode(res.body)['message']);
    final id=jsonDecode(res.body)['data']['_id'];
    expect(id,isNotEmpty);
    final list=await ApiClient.get('/bookings/client');
    expect(list.statusCode,200);
    expect(list.body,contains(id));
    auth.dispose();
  });
}
