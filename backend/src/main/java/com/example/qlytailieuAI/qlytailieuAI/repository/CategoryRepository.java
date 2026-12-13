package com.example.qlytailieuAI.qlytailieuAI.repository;

import com.example.qlytailieuAI.qlytailieuAI.entity.Category;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface CategoryRepository extends JpaRepository<Category, Integer> {

    List<Category> findAllByStatusOrderByNameAsc(String status);

    Optional<Category> findByIdAndStatus(Integer id, String status);

    boolean existsByParentCategory_Id(Integer parentCategoryId);

    @Query("""
        SELECT COUNT(c) > 0
        FROM Category c
        WHERE LOWER(c.name) = LOWER(:name)
          AND (
                (:parentId IS NULL AND c.parentCategory IS NULL)
                OR c.parentCategory.id = :parentId
          )
          AND (:excludeId IS NULL OR c.id <> :excludeId)
    """)
    boolean existsDuplicateName(
            @Param("name") String name,
            @Param("parentId") Integer parentId,
            @Param("excludeId") Integer excludeId
    );
}