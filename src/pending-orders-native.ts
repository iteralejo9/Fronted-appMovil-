import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import {session} from './api';
import {PendingOperations} from './pending-orders';
const options={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
export const pendingOperations=new PendingOperations({get:key=>SecureStore.getItemAsync(key,options),set:(key,value)=>SecureStore.setItemAsync(key,value,options),clear:key=>SecureStore.deleteItemAsync(key,options)},()=>Crypto.randomUUID(),(path,init)=>session.request(path,init,false));
