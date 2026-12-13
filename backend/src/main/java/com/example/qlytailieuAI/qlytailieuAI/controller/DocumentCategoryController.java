package com.example.qlytailieuAI.qlytailieuAI.controller;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.ApiResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AssignCategoriesRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.service.DocumentCategoryService;

import jakarta.validation.Valid;

import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/documents/{documentId}/categories")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class DocumentCategoryController {

    DocumentCategoryService documentCategoryService;

    @GetMapping
    public ApiResponse<List<CategoryResponse>> getDocumentCategories(
            @PathVariable Integer documentId
    ) {
        return ApiResponse.<List<CategoryResponse>>builder()
                .data(documentCategoryService.getDocumentCategories(documentId))
                .build();
    }

    @PutMapping
    public ApiResponse<List<CategoryResponse>> assignCategories(
            @PathVariable Integer documentId,
            @RequestBody @Valid AssignCategoriesRequest request
    ) {
        return ApiResponse.<List<CategoryResponse>>builder()
                .data(documentCategoryService.assignCategories(documentId, request))
                .build();
    }
}