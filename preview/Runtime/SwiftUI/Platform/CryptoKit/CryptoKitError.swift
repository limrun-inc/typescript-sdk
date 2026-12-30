public enum CryptoKitError: Error {
    case incorrectKeySize, incorrectParameterSize, authenticationFailure, underlyingCoreCryptoError(error: Int32),
        wrapFailure, unwrapFailure, invalidParameter
}
public enum CryptoKitASN1Error: Error, Equatable {
    case invalidFieldIdentifier, unexpectedFieldType, invalidObjectIdentifier, invalidASN1Object,
        invalidASN1IntegerEncoding, truncatedASN1Field, unsupportedFieldLength, invalidPEMDocument
}
