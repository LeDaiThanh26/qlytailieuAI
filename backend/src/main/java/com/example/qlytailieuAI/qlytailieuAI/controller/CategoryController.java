package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.service.CategoryService;

import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/categories")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class CategoryController {

    CategoryService categoryService;

    @GetMapping
    public ApiResponse<List<CategoryResponse>> getCategories() {
        return ApiResponse.<List<CategoryResponse>>builder()
                .data(categoryService.getCategories())
                .build();
    }

    @GetMapping("/{categoryId}")
    public ApiResponse<CategoryResponse> getCategory(
            @PathVariable Integer categoryId
    ) {
        return ApiResponse.<CategoryResponse>builder()
                .data(categoryService.getCategory(categoryId))
                .build();
    }
}