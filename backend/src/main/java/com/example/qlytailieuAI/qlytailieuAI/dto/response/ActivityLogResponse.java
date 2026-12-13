package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ActivityLogResponse {

    private Integer logId;

    private Integer userId;

    private String userName;

    private String userEmail;

    private Integer documentId;

    private String documentTitle;

    private Integer versionId;

    private Integer versionNumber;

    private Integer shareId;

    private String action;

    private String detail;

    private LocalDateTime occurredAt;
}