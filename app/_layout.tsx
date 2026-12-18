import { Provider } from '../src/context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Toaster } from 'sonner-native';
import { ConfirmationProvider } from '../src/bottom-sheet';
import { WorkOrderAlerts } from '../src/work-order-alerts-native';
import { ThemeProvider } from '../src/ui/theme-context';
import { AppShell } from '../src/ui/shell';
export default function Layout() { return <GestureHandlerRootView style={{flex:1}}><Provider><ThemeProvider><ConfirmationProvider><AppShell /><WorkOrderAlerts /><Toaster /></ConfirmationProvider></ThemeProvider></Provider></GestureHandlerRootView>; }
