package com.example.qlytailieuAI.qlytailieuAI.exception;

import lombok.Getter;

@Getter
public class AppException extends RuntimeException {
    private final ErrorCode errorCode;

    public AppException(ErrorCode errorCode) {
        super(errorCode != null ? errorCode.getMessage() : null);
        this.errorCode = errorCode;
    }

    public AppException(ErrorCode errorCode, String detailMessage) {
        super(detailMessage != null && !detailMessage.isBlank()
                ? detailMessage
                : (errorCode != null ? errorCode.getMessage() : null));
        this.errorCode = errorCode;
    }
}
