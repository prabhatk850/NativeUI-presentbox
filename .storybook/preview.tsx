import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import type { Preview } from '@storybook/react-native-web-vite';
import { createQueryClient } from '../src/queries';
import '../web/fonts.css';

const Stack = createNativeStackNavigator();
const queryClient = createQueryClient(); // components load CMS data through TanStack Query

// Components use navigation hooks (useNavigation / useRoute / useLinkTo), so every story
// renders as the "Home" screen of a tiny navigator; links to /products land on a stub.
const preview: Preview = {
  decorators: [
    (Story) => (
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <NavigationContainer>
            <Stack.Navigator screenOptions={{ headerShown: false }}>
              <Stack.Screen name="Home">{() => <Story />}</Stack.Screen>
              <Stack.Screen name="Products">{() => <Text>products page</Text>}</Stack.Screen>
              <Stack.Screen name="Cart">{() => <Text>cart page</Text>}</Stack.Screen>
              <Stack.Screen name="Checkout">{() => <Text>checkout page</Text>}</Stack.Screen>
              <Stack.Screen name="Profile">{() => <Text>profile page</Text>}</Stack.Screen>
              <Stack.Screen name="ProductDetail">{() => <Text>product page</Text>}</Stack.Screen>
              <Stack.Screen name="Orders">{() => <Text>orders page</Text>}</Stack.Screen>
              <Stack.Screen name="OrderDetail">{() => <Text>order page</Text>}</Stack.Screen>
              <Stack.Screen name="PaymentMethods">{() => <Text>payment methods page</Text>}</Stack.Screen>
              <Stack.Screen name="Help">{() => <Text>help page</Text>}</Stack.Screen>
              <Stack.Screen name="Occasions">{() => <Text>occasions page</Text>}</Stack.Screen>
              <Stack.Screen name="About">{() => <Text>about page</Text>}</Stack.Screen>
              <Stack.Screen name="Careers">{() => <Text>careers page</Text>}</Stack.Screen>
              <Stack.Screen name="Inventory">{() => <Text>inventory page</Text>}</Stack.Screen>
            </Stack.Navigator>
          </NavigationContainer>
        </SafeAreaProvider>
      </QueryClientProvider>
    ),
  ],
};

export default preview;
