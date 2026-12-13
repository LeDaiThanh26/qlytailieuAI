package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentShareResponse {

    private Integer id;

    private Integer documentId;

    private String documentTitle;

    private Integer sharedByUserId;

    private String sharedByUserName;

    private String sharedByUserEmail;

    private Integer sharedToUserId;

    private String sharedToUserName;

    private String sharedToUserEmail;

    private String accessLevel;

    private String shareToken;

    private LocalDateTime createdAt;

    private LocalDateTime expiresAt;
}