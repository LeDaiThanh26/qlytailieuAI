package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.request.CategoryCreationRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.CategoryUpdateRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Category;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.exception.AppException;
import com.example.qlytailieuAI.qlytailieuAI.exception.ErrorCode;
import com.example.qlytailieuAI.qlytailieuAI.mapper.CategoryMapper;
import com.example.qlytailieuAI.qlytailieuAI.repository.CategoryRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.DocumentCategoryRepository;

import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class CategoryService {

    CategoryRepository categoryRepository;
    DocumentCategoryRepository documentCategoryRepository;
    CategoryMapper categoryMapper;
    CurrentUserService currentUserService;

    static String ACTIVE = "ACTIVE";

    @Transactional(readOnly = true)
    public List<CategoryResponse> getCategories() {
        User currentUser = currentUserService.getCurrentUser();
        Map<Integer, Long> countByCategoryId = new HashMap<>();
        for (Object[] row : documentCategoryRepository.countAccessibleDocumentsPerCategory(currentUser.getId())) {
            Integer catId = (Integer) row[0];
            Long count = ((Number) row[1]).longValue();
            countByCategoryId.put(catId, count);
        }

        return categoryRepository.findAllByStatusOrderByNameAsc(ACTIVE)
                .stream()
                .map(c -> {
                    CategoryResponse res = categoryMapper.toCategoryResponse(c);
                    res.setDocumentCount(countByCategoryId.getOrDefault(c.getId(), 0L));
                    return res;
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public CategoryResponse getCategory(Integer categoryId) {
        User currentUser = currentUserService.getCurrentUser();
        Category category = getActiveCategory(categoryId);
        CategoryResponse res = categoryMapper.toCategoryResponse(category);
        res.setDocumentCount(
                documentCategoryRepository.countAccessibleByCategoryIdAndUserId(category.getId(), currentUser.getId())
        );
        return res;
    }

    @Transactional
    public CategoryResponse createCategory(CategoryCreationRequest request) {
        User currentUser = currentUserService.getCurrentUser();

        String name = request.getName().trim();

        Category parentCategory = null;

        if (request.getParentCategoryId() != null) {
            parentCategory = getActiveCategory(request.getParentCategoryId());
        }

        validateDuplicateName(name, parentCategory, null);

        LocalDateTime now = LocalDateTime.now();

        Category category = Category.builder()
                .name(name)
                .description(request.getDescription())
                .parentCategory(parentCategory)
                .createdByUser(currentUser)
                .status(ACTIVE)
                .createdAt(now)
                .updatedAt(now)
                .build();

        return categoryMapper.toCategoryResponse(
                categoryRepository.save(category)
        );
    }

    @Transactional
    public CategoryResponse updateCategory(
            Integer categoryId,
            CategoryUpdateRequest request
    ) {
        Category category = getCategoryById(categoryId);

        if (request.getName() != null) {
            String name = request.getName().trim();

            if (name.isBlank()) {
                throw new AppException(ErrorCode.INVALID_CATEGORY_NAME);
            }

            category.setName(name);
        }

        if (request.getDescription() != null) {
            category.setDescription(request.getDescription());
        }

        if (Boolean.TRUE.equals(request.getMoveToRoot())
                && request.getParentCategoryId() != null) {
            throw new AppException(ErrorCode.INVALID_CATEGORY_PARENT);
        }

        if (Boolean.TRUE.equals(request.getMoveToRoot())) {
            category.setParentCategory(null);
        } else if (request.getParentCategoryId() != null) {
            Category newParent = getActiveCategory(request.getParentCategoryId());

            validateParent(category, newParent);

            category.setParentCategory(newParent);
        }

        validateDuplicateName(
                category.getName(),
                category.getParentCategory(),
                category.getId()
        );

        category.setUpdatedAt(LocalDateTime.now());

        return categoryMapper.toCategoryResponse(
                categoryRepository.save(category)
        );
    }

    @Transactional
    public void deleteCategory(Integer categoryId) {
        Category category = getCategoryById(categoryId);

        if (categoryRepository.existsByParentCategory_Id(categoryId)) {
            throw new AppException(ErrorCode.CATEGORY_HAS_CHILDREN);
        }

        if (documentCategoryRepository.countByCategory_IdAndDocument_DeletedFalse(categoryId) > 0) {
            throw new AppException(ErrorCode.CATEGORY_IN_USE);
        }

        // Gỡ liên kết còn sót với các tài liệu đã xóa mềm (trong thùng rác) trước khi xóa danh mục
        documentCategoryRepository.deleteByCategoryId(categoryId);
        categoryRepository.delete(category);
    }

    private Category getCategoryById(Integer categoryId) {
        return categoryRepository.findById(categoryId)
                .orElseThrow(() ->
                        new AppException(ErrorCode.CATEGORY_NOT_EXISTED)
                );
    }

    private Category getActiveCategory(Integer categoryId) {
        return categoryRepository.findByIdAndStatus(categoryId, ACTIVE)
                .orElseThrow(() ->
                        new AppException(ErrorCode.CATEGORY_NOT_EXISTED)
                );
    }

    private void validateDuplicateName(
            String name,
            Category parentCategory,
            Integer excludeId
    ) {
        Integer parentId = parentCategory == null
                ? null
                : parentCategory.getId();

        if (categoryRepository.existsDuplicateName(
                name,
                parentId,
                excludeId
        )) {
            throw new AppException(ErrorCode.CATEGORY_NAME_EXISTED);
        }
    }

    private void validateParent(Category category, Category newParent) {
        if (category.getId().equals(newParent.getId())) {
            throw new AppException(ErrorCode.INVALID_CATEGORY_PARENT);
        }

        Category current = newParent;

        while (current != null) {
            if (current.getId().equals(category.getId())) {
                throw new AppException(ErrorCode.INVALID_CATEGORY_PARENT);
            }

            current = current.getParentCategory();
        }
    }
}