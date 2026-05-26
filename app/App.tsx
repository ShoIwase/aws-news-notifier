import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import FeedScreen from './src/screens/FeedScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { usePushNotifications } from './src/hooks/usePushNotifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { TouchableOpacity, Text } from 'react-native';

const Stack = createNativeStackNavigator();

export default function App() {
  const [subscribedServices, setSubscribedServices] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem('subscribed_services').then(val => {
      if (val) setSubscribedServices(JSON.parse(val));
    });
  }, []);

  usePushNotifications(subscribedServices);

  return (
    <NavigationContainer>
      <StatusBar style="auto" />
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: '#232F3E' },
          headerTintColor: '#FF9900',
          headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        <Stack.Screen
          name="Feed"
          component={FeedScreen}
          options={({ navigation }) => ({
            title: 'AWS 新機能',
            headerRight: () => (
              <TouchableOpacity onPress={() => navigation.navigate('Settings')}>
                <Text style={{ color: '#FF9900', fontSize: 15 }}>設定</Text>
              </TouchableOpacity>
            ),
          })}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: 'サービスフィルター' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
