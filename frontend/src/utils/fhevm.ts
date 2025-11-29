import { BrowserProvider, getAddress } from "ethers";

let fheInstance: any = null;

export const initializeFheInstance = async () => {
    if (fheInstance) return fheInstance;

    if (typeof window === 'undefined' || !window.ethereum) {
        throw new Error('Ethereum provider not found');
    }

    // @ts-ignore
    const sdk = window.RelayerSDK || window.relayerSDK;
    if (!sdk) {
        throw new Error('RelayerSDK not loaded');
    }

    const { initSDK, createInstance, SepoliaConfig } = sdk;

    await initSDK();

    const config = { ...SepoliaConfig, network: window.ethereum };

    try {
        fheInstance = await createInstance(config);
        return fheInstance;
    } catch (err) {
        console.error('FHEVM initialization failed:', err);
        throw err;
    }
};

export const getFheInstance = () => fheInstance;

export const createEncryptedInput = async (contractAddress: string, userAddress: string, value: number) => {
    const instance = await initializeFheInstance();
    const inputHandle = instance.createEncryptedInput(contractAddress, userAddress);
    inputHandle.add32(value);
    return await inputHandle.encrypt();
};

export const reencrypt = async (handle: bigint | string, contractAddress: string, userAddress: string) => {
    const instance = await initializeFheInstance();

    // Ensure addresses are checksummed
    const checksummedContractAddress = getAddress(contractAddress);
    const checksummedUserAddress = getAddress(userAddress);

    // Generate a temporary keypair for re-encryption
    const keypair = instance.generateKeypair();
    
    // Convert handle to proper format (hex string without 0x, 64 chars)
    let handleStr: string;
    if (typeof handle === 'bigint') {
        handleStr = handle.toString(16).padStart(64, '0');
    } else if (typeof handle === 'string') {
        handleStr = handle.startsWith('0x') ? handle.slice(2) : handle;
        handleStr = handleStr.padStart(64, '0');
    } else {
        handleStr = BigInt(handle).toString(16).padStart(64, '0');
    }

    const handleContractPairs = [
        {
            handle: handleStr,
            contractAddress: checksummedContractAddress,
        },
    ];

    const startTimeStamp = Math.floor(Date.now() / 1000).toString();
    const durationDays = "10";
    const contractAddresses = [checksummedContractAddress];

    // Create EIP-712 signature for authorization
    const eip712 = instance.createEIP712(
        keypair.publicKey,
        contractAddresses,
        startTimeStamp,
        durationDays
    );

    // Request user signature via Metamask
    const provider = new BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message
    );

    // Perform re-encryption using userDecrypt
    const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace("0x", ""),
        contractAddresses,
        checksummedUserAddress,
        startTimeStamp,
        durationDays
    );

    // Log result for debugging
    console.log("reencrypt result:", result, "handleStr:", handleStr);
    
    // Try multiple key formats to find the value
    let value = result[handleStr];
    if (value === undefined || value === null) {
        // Try with 0x prefix
        const handleStrWith0x = '0x' + handleStr;
        value = result[handleStrWith0x];
    }
    if (value === undefined || value === null) {
        // Try BigInt string
        const handleBigIntStr = BigInt('0x' + handleStr).toString();
        value = result[handleBigIntStr];
    }
    if (value === undefined || value === null) {
        // Try original handle format if it was a string
        if (typeof handle === 'string') {
            value = result[handle];
        }
    }
    if (value === undefined || value === null) {
        // Log all available keys
        const availableKeys = Object.keys(result).slice(0, 10);
        console.warn("reencrypt: Value not found. Available keys (first 10):", availableKeys);
        throw new Error(`No value found in reencrypt result for handle ${handleStr.substring(0, 16)}...`);
    }
    
    return value;
};

// Re-encrypt multiple handles in one signature
export const reencryptMultiple = async (handles: (bigint | string)[], contractAddress: string, userAddress: string): Promise<any[]> => {
    const instance = await initializeFheInstance();

    // Ensure addresses are checksummed
    const checksummedContractAddress = getAddress(contractAddress);
    const checksummedUserAddress = getAddress(userAddress);

    // Generate a temporary keypair for re-encryption
    const keypair = instance.generateKeypair();
    
    // Convert handles to proper format (hex string without 0x, 64 chars)
    const handleStrings: string[] = [];
    const handleContractPairs = handles.map(handle => {
        // Convert bigint to hex string, remove 0x, pad to 64 chars
        let handleStr: string;
        if (typeof handle === 'bigint') {
            handleStr = handle.toString(16).padStart(64, '0');
        } else if (typeof handle === 'string') {
            handleStr = handle.startsWith('0x') ? handle.slice(2) : handle;
            handleStr = handleStr.padStart(64, '0');
        } else {
            handleStr = BigInt(handle).toString(16).padStart(64, '0');
        }
        handleStrings.push(handleStr);
        return {
            handle: handleStr,
            contractAddress: checksummedContractAddress,
        };
    });

    const startTimeStamp = Math.floor(Date.now() / 1000).toString();
    const durationDays = "10";
    const contractAddresses = [checksummedContractAddress];

    // Create EIP-712 signature for authorization (only once for all handles)
    const eip712 = instance.createEIP712(
        keypair.publicKey,
        contractAddresses,
        startTimeStamp,
        durationDays
    );

    // Request user signature via Metamask (only once)
    const provider = new BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message
    );

    // Perform re-encryption using userDecrypt for all handles at once
    const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace("0x", ""),
        contractAddresses,
        checksummedUserAddress,
        startTimeStamp,
        durationDays
    );

    // SDK might return result as object with handle keys, or as array
    if (Array.isArray(result)) {
        // If result is array, return it directly (assuming same order)
        return result;
    }

    // Return array of decrypted values in the same order as handles
    // SDK might return result with decimal string keys (from original handle.toString())
    return handles.map((handle, index) => {
        const handleStr = handleStrings[index];
        
        // Try different key formats
        let value = result[handleStr];
        
        if (value === undefined || value === null) {
            // Try decimal string (original handle.toString())
            const decimalKey = typeof handle === 'bigint' ? handle.toString() : 
                              typeof handle === 'string' ? (handle.startsWith('0x') ? BigInt(handle).toString() : handle) :
                              BigInt(handle).toString();
            value = result[decimalKey];
        }
        
        if (value === undefined || value === null) {
            // Try with 0x prefix
            value = result['0x' + handleStr];
        }
        
        if (value === undefined || value === null) {
            console.error(`No value found for handle. Hex key: ${handleStr}, Decimal key: ${typeof handle === 'bigint' ? handle.toString() : 'N/A'}, Result keys:`, Object.keys(result));
            throw new Error(`No value returned for handle at index ${index}`);
        }
        
        return value;
    });
};

// Public decrypt multiple handles at once
export const publicDecryptMultiple = async (handles: bigint[], _contractAddress: string, timeoutMs: number = 120000) => {
    const instance = await initializeFheInstance();
    
    // Convert handles to hex strings (64 chars, no 0x prefix)
    const handleHexArray = handles.map(h => {
        const hex = h.toString(16).padStart(64, '0');
        return hex;
    });

    try {
        const decryptPromise = instance.publicDecrypt(handleHexArray);
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => {
                reject(new Error(`publicDecrypt timeout after ${timeoutMs}ms`));
            }, timeoutMs);
        });
        
        const result = await Promise.race([decryptPromise, timeoutPromise]);

        // SDK might return result as object with handle keys, or as array
        if (Array.isArray(result)) {
            // If result is array, return array of abiEncodedClearValues
            return result.map((clearValue: any) => {
                const abiEncodedClearValues = typeof clearValue === 'bigint' 
                    ? '0x' + clearValue.toString(16).padStart(16, '0') 
                    : '0x' + BigInt(clearValue).toString(16).padStart(16, '0');
                return abiEncodedClearValues;
            });
        }

        // Result is object with handle keys - try multiple key formats
        const results: string[] = [];
        for (let i = 0; i < handleHexArray.length; i++) {
            const handleHex = handleHexArray[i];
            const originalHandle = handles[i];
            let clearValue: any;
            let found = false;
            
            // Try different key formats that SDK might use
            const possibleKeys = [
                handleHex,  // hex without 0x (64 chars)
                '0x' + handleHex,  // hex with 0x prefix
                originalHandle.toString(),  // decimal string
                BigInt(originalHandle).toString(16).padStart(64, '0'),  // alternative hex format
            ];
            
            for (const key of possibleKeys) {
                if (result.clearValues && result.clearValues[key] !== undefined) {
                    clearValue = result.clearValues[key];
                    found = true;
                    break;
                } else if (result[key] !== undefined && result[key] !== null) {
                    const handleResult = result[key];
                    if (typeof handleResult === 'object') {
                        clearValue = handleResult.clearValue || handleResult.value;
                    } else {
                        clearValue = handleResult;
                    }
                    found = true;
                    break;
                }
            }
            
            if (!found) {
                // Log available keys for debugging
                const availableKeys = result.clearValues ? Object.keys(result.clearValues).slice(0, 5) : Object.keys(result).slice(0, 5);
                console.warn(`No value found for handle ${handleHex.substring(0, 16)}... Available keys (first 5):`, availableKeys);
                throw new Error(`No value found for handle ${handleHex.substring(0, 16)}...`);
            }

            const abiEncodedClearValues = typeof clearValue === 'bigint' 
                ? '0x' + clearValue.toString(16).padStart(16, '0') 
                : '0x' + BigInt(clearValue).toString(16).padStart(16, '0');
            
            results.push(abiEncodedClearValues);
        }
        return results;
    } catch (error) {
        console.error("publicDecryptMultiple failed:", error);
        throw error;
    }
};

export const publicDecrypt = async (handles: bigint[], _contractAddress: string, timeoutMs: number = 120000) => {
    const instance = await initializeFheInstance();
    
    // Convert handles to hex strings (64 chars, no 0x prefix)
    const handleHexArray = handles.map(h => {
        const hex = h.toString(16).padStart(64, '0');
        return hex;
    });

    try {
        const decryptPromise = instance.publicDecrypt(handleHexArray);
        const timeoutPromise = new Promise((_, reject) => {
            setTimeout(() => {
                reject(new Error(`publicDecrypt timeout after ${timeoutMs}ms`));
            }, timeoutMs);
        });
        
        const result = await Promise.race([decryptPromise, timeoutPromise]);

        // SDK v0.9: Try different possible response formats
        const handleHex = handleHexArray[0];
        let clearValue: any;
        let decryptionProof: any;

        if (result.clearValues && result.clearValues[handleHex] !== undefined) {
            clearValue = result.clearValues[handleHex];
            decryptionProof = result.decryptionProof;
        } else if (result[handleHex]) {
            const handleResult = result[handleHex];
            if (typeof handleResult === 'object') {
                clearValue = handleResult.clearValue || handleResult.value;
                decryptionProof = handleResult.decryptionProof || handleResult.proof;
            } else {
                clearValue = handleResult;
                decryptionProof = result.decryptionProof || result.proof;
            }
        } else if (Array.isArray(result) && result.length >= 2) {
            clearValue = result[0];
            decryptionProof = result[1];
        } else {
            clearValue = result.clearValue || result.value;
            decryptionProof = result.decryptionProof || result.proof;
        }

        if (clearValue === undefined || decryptionProof === undefined) {
            throw new Error(`Invalid publicDecrypt response format. Result: ${JSON.stringify(result)}`);
        }

        // For contract, we need abiEncodedClearValues (uint64)
        const abiEncodedClearValues = typeof clearValue === 'bigint' 
            ? '0x' + clearValue.toString(16).padStart(16, '0') 
            : '0x' + BigInt(clearValue).toString(16).padStart(16, '0');

        return { abiEncodedClearValues, decryptionProof };
    } catch (error) {
        console.error("publicDecrypt failed:", error);
        throw error;
    }
};