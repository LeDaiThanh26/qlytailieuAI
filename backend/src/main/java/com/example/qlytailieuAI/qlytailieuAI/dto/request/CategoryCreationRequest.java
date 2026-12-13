package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CategoryCreationRequest {

    @NotBlank(message = "Category name must not be blank")
    @Size(max = 150, message = "Category name must not exceed 150 characters")
    String name;

    @Size(max = 255, message = "Description must not exceed 255 characters")
    String description;

    Integer parentCategoryId;
}