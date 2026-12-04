import { Stack } from 'expo-router';
import { Provider } from '../src/context';
export default function Layout() { return <Provider><Stack screenOptions={{headerStyle:{backgroundColor:'#102a43'},headerTintColor:'#fff',contentStyle:{backgroundColor:'#f4f9fa'},title:'VidriAlumControl'}} /></Provider>; }
