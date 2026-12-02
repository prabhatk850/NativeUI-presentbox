import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import Page from '../screens/Page/Page';
import ProductDetail from '../screens/ProductDetail/ProductDetail';
import { InventoryScreen } from '../screens/Inventory/Inventory';
import { CheckoutScreen } from '../screens/Checkout/Checkout';
import { OrderDetailScreen } from '../screens/OrderDetail/OrderDetail';
import { watchAuth } from '../services/authService';
import { watchCartSync } from '../services/cartSync';
import { createQueryClient } from '../queries';
import { linking, type RootStackParamList } from './navigation';

const Stack = createNativeStackNavigator<RootStackParamList>();
const queryClient = createQueryClient(); // server-state cache for the app's lifetime (client state: src/store)

function App() {
  // for the app's lifetime: the store follows the signed-in user, and their cart follows them to the server
  useEffect(() => {
    const stopAuth = watchAuth();
    const stopCartSync = watchCartSync();
    return () => {
      stopAuth();
      stopCartSync();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <NavigationContainer linking={linking} documentTitle={{ formatter: () => 'PresentBox' }}>
          {/* every route renders its Contentful page (see Page); the product sheet is a template for each product entry */}
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Home" component={Page} />
            <Stack.Screen name="Products" component={Page} />
            <Stack.Screen name="Cart" component={Page} />
            <Stack.Screen name="Checkout" component={CheckoutScreen} />
            <Stack.Screen name="Profile" component={Page} />
            {/* drawn as a sheet over the page underneath, which stays visible */}
            <Stack.Screen name="ProductDetail" component={ProductDetail} options={{ presentation: 'transparentModal', animation: 'none' }} />
            <Stack.Screen name="Orders" component={Page} />
            <Stack.Screen name="OrderDetail" component={OrderDetailScreen} />
            <Stack.Screen name="PaymentMethods" component={Page} />
            <Stack.Screen name="Help" component={Page} />
            <Stack.Screen name="Occasions" component={Page} />
            <Stack.Screen name="About" component={Page} />
            <Stack.Screen name="Careers" component={Page} />
            <Stack.Screen name="Inventory" component={InventoryScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

export default App;
