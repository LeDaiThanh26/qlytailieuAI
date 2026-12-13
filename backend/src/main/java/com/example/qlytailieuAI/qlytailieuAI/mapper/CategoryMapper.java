package com.example.qlytailieuAI.qlytailieuAI.mapper;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.CategoryResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Category;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

@Mapper(componentModel = "spring")
public interface CategoryMapper {

    @Mapping(source = "parentCategory.id", target = "parentCategoryId")
    @Mapping(source = "parentCategory.name", target = "parentCategoryName")
    @Mapping(source = "createdByUser.id", target = "createdByUserId")
    CategoryResponse toCategoryResponse(Category category);
}