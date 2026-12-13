package com.example.qlytailieuAI.qlytailieuAI.repository;

import java.util.List;
import java.util.Optional;

import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, Integer> {
    Optional<User> findByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCaseAndIdNot(String email, Integer id);
    boolean existsByRole_NameIgnoreCase(String roleName);
    long countByStatusIgnoreCase(String status);

    @Query("""
        SELECT u FROM User u
        WHERE u.id <> :currentUserId
          AND (:q IS NULL OR :q = '' OR LOWER(u.fullName) LIKE LOWER(CONCAT('%', :q, '%')) OR LOWER(u.email) LIKE LOWER(CONCAT('%', :q, '%')))
        ORDER BY u.fullName ASC
    """)
    List<User> searchUsers(@Param("currentUserId") Integer currentUserId, @Param("q") String q);
}
