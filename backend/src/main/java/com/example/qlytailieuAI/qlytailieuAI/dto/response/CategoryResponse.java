package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CategoryResponse {

    Integer id;

    String name;

    String description;

    String status;

    Integer parentCategoryId;

    String parentCategoryName;

    Integer createdByUserId;

    Long documentCount;

    LocalDateTime createdAt;

    LocalDateTime updatedAt;
}